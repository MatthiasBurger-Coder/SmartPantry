package de.smartpantry.shopping;

import java.math.BigDecimal;
import java.time.Instant;
import java.util.HashMap;
import java.util.List;
import java.util.Map;
import java.util.Objects;
import java.util.UUID;
import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.stereotype.Repository;

/** Aufruf im Sitzungsvorgang. Haushaltssperre, Änderung, Quittung und Hinweis teilen einen Commit. */
@Repository
public class ShoppingSync {
    public enum Field { NAME, OPEN_QUANTITY }
    public record Change(UUID eventId, UUID membershipId, Field field, UUID targetId, String value,
                         long baseVersion, Instant anchorTime, Instant changedAt) {}
    public record Result(String status, long version) {}
    public record Snapshot(List<JdbcShoppingLists.Position> positions, Map<String,Long> versions,
                           Instant serverTime, UUID membershipId, List<JdbcShoppingTrips.Trip> trips, long revision) {}
    public record EditContext(UUID membershipId, Instant serverTime, Map<String,Long> versions) {}
    public record EditablePosition(UUID id, String name, String unit, BigDecimal quantity,
                                   List<JdbcShoppingLists.HouseholdItem> shares, EditContext editContext) {}
    private record Previous(long seq, Instant time, String value) {}
    private final JdbcTemplate db;
    private final JdbcShoppingLists lists;

    private final JdbcShoppingTrips trips;

    public ShoppingSync(JdbcTemplate db, JdbcShoppingLists lists, JdbcShoppingTrips trips) {
        this.db=db;
        this.lists=lists;
        this.trips=trips;
    }

    static void changed(JdbcTemplate db, UUID home) {
        db.update("""
                INSERT INTO shopping_revision(household_id,revision) VALUES (?,1)
                ON CONFLICT (household_id) DO UPDATE SET revision=shopping_revision.revision+1
                """, home);
    }

    public long revision(UUID actor, UUID home, UUID member) {
        if (!membership(actor,home).equals(member)) throw new JdbcShoppingLists.NotFound();
        return current(home);
    }

    private long current(UUID home) {
        return db.queryForObject("SELECT COALESCE(MAX(revision),0) FROM shopping_revision WHERE household_id=?", Long.class,home);
    }

    private UUID membership(UUID actor, UUID home) {
        lists.lockPositions(actor, home);
        return db.queryForObject("SELECT COALESCE(membership_id,user_id) FROM household_member WHERE user_id=? AND household_id=?",
                UUID.class, actor, home);
    }

    public Snapshot snapshot(UUID actor, UUID home, Instant now) {
        UUID member = membership(actor,home);
        var positions = lists.positions(actor,home);
        Map<String,Long> versions = new HashMap<>();
        db.query("""
                SELECT field_name,target_id,MAX(seq) FROM (
                  SELECT field_name,target_id,seq FROM shopping_field_event WHERE household_id=? AND applied
                  UNION ALL SELECT 'OPEN_QUANTITY',item_id,seq FROM shopping_quantity_barrier WHERE household_id=?
                ) revisions GROUP BY field_name,target_id
                """, row -> { versions.put(row.getString(1)+":"+row.getObject(2), row.getLong(3)); }, home,home);
        // Nur noch vorhandene Positionen und Anteile ausliefern.
        Map<String,Long> visible = new HashMap<>();
        for (var position : positions) {
            copyVersion(versions, visible, Field.NAME, position.id());
            for (var share : position.shares()) copyVersion(versions, visible, Field.OPEN_QUANTITY, share.id());
        }
        return new Snapshot(positions,visible,now,member,trips.open(actor,home),current(home));
    }

    private static void copyVersion(Map<String,Long> all, Map<String,Long> result, Field field, UUID id) {
        String key = field+":"+id;
        if (all.containsKey(key)) result.put(key,all.get(key));
    }

    public List<EditablePosition> editablePositions(UUID actor, UUID home, Instant now) {
        Snapshot state=snapshot(actor,home,now);
        return state.positions.stream().map(p -> {
            Map<String,Long> versions=new HashMap<>();
            copyVersion(state.versions,versions,Field.NAME,p.id());
            for (var share:p.shares()) copyVersion(state.versions,versions,Field.OPEN_QUANTITY,share.id());
            return new EditablePosition(p.id(),p.name(),p.unit(),p.quantity(),p.shares(),
                    new EditContext(state.membershipId,now,versions));
        }).toList();
    }

    public void online(UUID actor, UUID home, Field field, UUID target, String value, Instant now) {
        UUID member = membership(actor,home);
        apply(actor,home,new Change(UUID.randomUUID(),member,field,target,value,0,now,now),now,true);
    }

    public Result sync(UUID actor, UUID home, Change change, Instant now) {
        if (!membership(actor,home).equals(change.membershipId)) throw new JdbcShoppingLists.NotFound();
        return apply(actor,home,change,now,false);
    }

    private Result apply(UUID actor, UUID home, Change change, Instant now, boolean online) {
        var receipt = replay(actor,home,change);
        if (receipt != null) return receipt;
        if (change.field == Field.OPEN_QUANTITY) lists.requireQuantityEditor(actor,home,change.targetId);
        else if (!Boolean.TRUE.equals(db.queryForObject("""
                SELECT EXISTS(SELECT 1 FROM private_list_item WHERE household_id=? AND COALESCE(position_id,id)=?
                  UNION ALL SELECT 1 FROM household_common_item WHERE household_id=? AND COALESCE(position_id,id)=?)
                """, Boolean.class,home,change.targetId,home,change.targetId))) throw new JdbcShoppingLists.NotFound();
        Previous previous = db.query("""
                SELECT seq,effective_ms,effective_sub_ms,proposed FROM shopping_field_event WHERE household_id=? AND target_id=? AND field_name=?
                  AND applied ORDER BY seq DESC LIMIT 1
                """, (row,index) -> new Previous(row.getLong(1),Instant.ofEpochMilli(row.getLong(2)).plusNanos(row.getInt(3)),row.getString(4)),
                home,change.targetId,change.field.name()).stream().findFirst().orElse(new Previous(0,Instant.EPOCH,null));
        long barrier = change.field == Field.OPEN_QUANTITY ? db.queryForObject("""
                SELECT COALESCE(MAX(seq),0) FROM shopping_quantity_barrier WHERE household_id=? AND item_id=?
                """,Long.class, home,change.targetId) : 0;
        long base = online ? Math.max(previous.seq,barrier) : change.baseVersion;
        long current = Math.max(previous.seq,barrier);
        var decision = ShoppingFieldOrder.decide(base,current,barrier,previous.time,change.anchorTime,change.changedAt,now);
        Instant effective = decision.effectiveTime();
        boolean concurrent = base != current;
        boolean accepted = decision.accepted();
        long sequence = db.queryForObject("SELECT nextval('shopping_change_sequence')",Long.class);
        if (accepted) {
            if (change.field == Field.NAME) lists.rename(actor,home,change.targetId,change.value);
            else lists.openQuantity(actor,home,change.targetId,new BigDecimal(change.value));
        }
        long version = accepted ? sequence : current;
        db.update("""
                INSERT INTO shopping_field_event(household_id,actor_id,membership_id,event_id,target_id,field_name,proposed,
                  base_version,anchor_time,changed_at,effective_ms,effective_sub_ms,seq,result_version,applied)
                  VALUES (?,?,?,?,?,?,?,?,?,?,?,?,?,?,?)
                """,home,actor,change.membershipId,change.eventId,change.targetId,change.field.name(),change.value,
                base,string(change.anchorTime),string(change.changedAt),effective.toEpochMilli(),effective.getNano()%1_000_000,sequence,version,accepted);
        if (concurrent && (!accepted || !Objects.equals(change.value,previous.value)))
            notifyConflict(home,accepted ? previous.seq : sequence);
        return new Result(accepted ? "APPLIED" : "CONFLICT",version);
    }

    private Result replay(UUID actor, UUID home, Change change) {
        return db.query("""
                SELECT * FROM shopping_field_event WHERE household_id=? AND actor_id=? AND event_id=?
                """, (r,i) -> {
            if (!change.targetId.equals(r.getObject("target_id")) || !change.membershipId.equals(r.getObject("membership_id"))
                    || !change.field.name().equals(r.getString("field_name")) || !change.value.equals(r.getString("proposed"))
                    || change.baseVersion != r.getLong("base_version") || !Objects.equals(string(change.anchorTime),r.getString("anchor_time"))
                    || !Objects.equals(string(change.changedAt),r.getString("changed_at"))) throw new JdbcShoppingLists.KeyReused();
            return new Result(r.getBoolean("applied") ? "APPLIED" : "CONFLICT",r.getLong("result_version"));
        },home,actor,change.eventId).stream().findFirst().orElse(null);
    }

    private static String string(Instant time) { return time == null ? null : time.toString(); }

    private void notifyConflict(UUID home,long seq) {
        UUID notice = UUID.randomUUID();
        int count = db.update("""
                INSERT INTO account_notification(id,recipient_id,household_id,kind)
                SELECT ?,e.actor_id,e.household_id,'SHOPPING_CONFLICT' FROM shopping_field_event e JOIN household_member m
                  ON m.user_id=e.actor_id AND m.household_id=e.household_id AND COALESCE(m.membership_id,m.user_id)=e.membership_id
                WHERE e.household_id=? AND e.seq=?
                """,notice,home,seq);
        if (count != 0) db.update("UPDATE shopping_field_event SET notice_id=? WHERE seq=?",notice,seq);
    }

    static void reservationChanged(JdbcTemplate db, UUID home, UUID item) {
        db.update("""
                INSERT INTO shopping_quantity_barrier(household_id,item_id,seq) VALUES (?,?,nextval('shopping_change_sequence'))
                ON CONFLICT(household_id,item_id) DO UPDATE SET seq=EXCLUDED.seq
                """,home,item);
    }
}
