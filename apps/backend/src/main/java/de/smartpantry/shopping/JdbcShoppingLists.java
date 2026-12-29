package de.smartpantry.shopping;

import com.fasterxml.jackson.annotation.JsonInclude;
import java.math.BigDecimal;
import java.sql.Timestamp;
import java.time.Instant;
import java.util.ArrayList;
import java.util.LinkedHashMap;
import java.util.List;
import java.util.Objects;
import java.util.UUID;
import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.jdbc.core.ResultSetExtractor;
import org.springframework.jdbc.core.RowMapper;
import org.springframework.stereotype.Repository;
import org.springframework.transaction.annotation.Propagation;
import org.springframework.transaction.annotation.Transactional;

@Repository
@Transactional(propagation = Propagation.MANDATORY, noRollbackFor = {JdbcShoppingLists.NotFound.class,
        JdbcShoppingLists.KeyReused.class, JdbcShoppingLists.ItemReserved.class, JdbcShoppingLists.PositionConflict.class})
public class JdbcShoppingLists {
    public enum Recipient { SELF, ALL, MEMBER }
    public record PersonalItem(UUID id, String name, BigDecimal quantity, String unit, String privateNote,
            @JsonInclude(JsonInclude.Include.NON_NULL) UUID householdId,
            @JsonInclude(JsonInclude.Include.NON_NULL) String householdName) {}
    public record HouseholdItem(UUID id, String name, BigDecimal quantity, String unit, Recipient recipient, String ownerName, UUID membershipId) {}
    public record Position(UUID id, String name, String unit, BigDecimal quantity, List<HouseholdItem> shares) {}
    public record Choice(String placement, UUID positionId) {
        public static final Choice UNDECIDED = new Choice(null, null);
    }
    private record Destination(UUID id, String name) {}
    private record Claim(UUID id, boolean replay, boolean hasOriginal) {}
    public record Created<T>(boolean replay, T item) {}
    public static final class KeyReused extends RuntimeException {}
    public static final class NotFound extends RuntimeException {}
    public static final class ItemReserved extends RuntimeException {}
    public static final class PositionConflict extends RuntimeException {
        public PositionConflict(String code) { super(code); }
    }

    private static final String PERSONAL = """
            SELECT p.id,p.name,p.quantity,p.unit,p.private_note,h.id AS household_id,
                   COALESCE(m.personal_name,h.name) AS household_name
            FROM private_list_item p
            LEFT JOIN household_member m ON m.user_id=p.owner_id AND m.household_id=p.household_id
            LEFT JOIN household h ON h.id=m.household_id
            WHERE p.owner_id=? AND (p.household_id IS NULL OR m.user_id IS NOT NULL)
            """;
    private static final RowMapper<PersonalItem> PERSONAL_ITEM = (row, index) -> new PersonalItem(
            row.getObject("id", UUID.class), row.getString("name"), row.getBigDecimal("quantity"), row.getString("unit"),
            row.getString("private_note"), row.getObject("household_id", UUID.class), row.getString("household_name"));
    // Die gemeinsame Projektion lädt weder private Notizen noch ungeteilte Einträge.
    private static final String SHARED = """
            SELECT * FROM (
                SELECT p.id,COALESCE(p.position_id,p.id) AS position_id,p.name,p.quantity,p.unit,p.created_at,a.display_name AS owner_name,
                       COALESCE(m.membership_id,m.user_id) AS membership_id,
                       CASE WHEN p.owner_id=? THEN 'SELF' ELSE 'MEMBER' END AS recipient
                FROM private_list_item p JOIN user_account a ON a.id=p.owner_id
                JOIN household_member m ON m.user_id=p.owner_id AND m.household_id=p.household_id
                WHERE p.household_id=?
                UNION ALL
                SELECT c.id,COALESCE(c.position_id,c.id),c.name,c.quantity,c.unit,c.created_at,NULL,NULL,'ALL'
                FROM household_common_item c WHERE c.household_id=?
            ) items
            """;
    private static final RowMapper<HouseholdItem> HOUSEHOLD_ITEM = (row, index) -> new HouseholdItem(
            row.getObject("id", UUID.class), row.getString("name"), row.getBigDecimal("quantity"), row.getString("unit"),
            Recipient.valueOf(row.getString("recipient")), row.getString("owner_name"), row.getObject("membership_id", UUID.class));
    // Frühere Versionen speicherten den Schlüssel an der persönlichen Zeile.
    // Beim ersten Gebrauch und vor einer Übergabe übernehmen, auch bei parallelem Start mehrerer Instanzen.
    private static final String LEGACY_INTENT = """
            INSERT INTO shopping_item_intent(actor_id,creation_key,result_id,recipient)
            SELECT owner_id,creation_key,id,'SELF' FROM private_list_item
            WHERE owner_id=? AND creation_key IS NOT NULL
            """;
    private final JdbcTemplate db;

    public JdbcShoppingLists(JdbcTemplate db) { this.db = db; }

    public List<PersonalItem> personal(UUID actor) {
        return db.query(PERSONAL + " ORDER BY p.created_at,p.id", PERSONAL_ITEM, actor);
    }

    public List<HouseholdItem> household(UUID actor, UUID household) {
        requireMember(actor, household);
        return db.query(SHARED + " ORDER BY created_at,id", HOUSEHOLD_ITEM, actor, household, household);
    }

    public List<Position> positions(UUID actor, UUID household) {
        requireMember(actor, household);
        ResultSetExtractor<List<Position>> collect = rows -> {
            var groups = new LinkedHashMap<UUID, List<HouseholdItem>>();
            while (rows.next()) groups.computeIfAbsent(rows.getObject("position_id", UUID.class), ignored -> new ArrayList<>())
                    .add(HOUSEHOLD_ITEM.mapRow(rows, rows.getRow()));
            return groups.entrySet().stream().map(entry -> {
                var shares = entry.getValue();
                var first = shares.getFirst();
                var quantity = shares.stream().map(HouseholdItem::quantity).reduce(BigDecimal.ZERO, BigDecimal::add);
                return new Position(entry.getKey(), first.name, first.unit, quantity, shares);
            }).toList();
        };
        return db.query(SHARED + " ORDER BY created_at,id", collect, actor, household, household);
    }

    // FOR SHARE lässt unabhängige Einkäufe zu und wartet auf Austritt oder Auflösung (FOR NO KEY UPDATE).
    static boolean lockMember(JdbcTemplate db, UUID actor, UUID household) {
        return lockMember(db, actor, household, false);
    }

    static boolean lockMember(JdbcTemplate db, UUID actor, UUID household, boolean positionsWrite) {
        var homes = db.queryForList("""
                SELECT h.id FROM household h JOIN household_member m ON m.household_id=h.id
                WHERE h.id=? AND m.user_id=?
                """ + (positionsWrite ? " FOR NO KEY UPDATE OF h" : " FOR SHARE OF h"), UUID.class, household, actor);
        return !homes.isEmpty() && !db.queryForList("""
                SELECT user_id FROM household_member WHERE user_id=? AND household_id=? FOR UPDATE
                """, UUID.class, actor, household).isEmpty();
    }

    private void requireMember(UUID actor, UUID household) {
        if (!lockMember(db, actor, household)) throw new NotFound();
    }

    void lockPositions(UUID actor, UUID household) {
        if (!lockMember(db, actor, household, true)) throw new NotFound();
    }

    private Destination choose(UUID household, String name, String unit, Choice choice) {
        if ("SEPARATE".equals(choice.placement)) return new Destination(UUID.randomUUID(), name);
        var matches = db.query("""
                SELECT DISTINCT position_id,name FROM (
                  SELECT COALESCE(position_id,id) AS position_id,name FROM private_list_item
                    WHERE household_id=? AND LOWER(name)=LOWER(?) AND unit=?
                  UNION ALL
                  SELECT COALESCE(position_id,id),name FROM household_common_item
                    WHERE household_id=? AND LOWER(name)=LOWER(?) AND unit=?
                ) matches
                """, (row, index) -> new Destination(row.getObject("position_id",UUID.class), row.getString("name")),
                household, name, unit, household, name, unit);
        if (choice.positionId != null) return matches.stream().filter(match -> match.id.equals(choice.positionId))
                .findFirst().orElseThrow(() -> new PositionConflict("POSITION_CHANGED"));
        if (!matches.isEmpty()) throw new PositionConflict("MATCH_FOUND");
        return new Destination(UUID.randomUUID(), name);
    }

    public Created<PersonalItem> addPrivate(UUID actor, UUID key, PrivateListItem input, Instant now) {
        Claim claim = reserve(actor, key, null, Recipient.SELF, null, input, Choice.UNDECIDED);
        if (!claim.replay) insertPersonal(actor, actor, null, null, input, now);
        var item = db.query(PERSONAL + " AND p.id=?", PERSONAL_ITEM, actor, claim.id).stream()
                .findFirst().orElseThrow(KeyReused::new);
        if (!claim.hasOriginal) checkValues(input, item.name(), item.quantity(), item.unit());
        if (!Objects.equals(input.privateNote(), item.privateNote())) throw new KeyReused();
        return new Created<>(claim.replay, item);
    }

    public Created<HouseholdItem> addHousehold(UUID actor, UUID household, UUID key, Recipient recipient,
            UUID membership, PrivateListItem input, Instant now, Choice choice) {
        lockPositions(actor, household);
        UUID owner = actor;
        if (recipient == Recipient.MEMBER) {
            owner = db.queryForList("""
                    SELECT user_id FROM household_member WHERE household_id=? AND COALESCE(membership_id,user_id)=?
                    AND user_id<>? FOR UPDATE
                    """, UUID.class, household, membership, actor).stream().findFirst().orElseThrow(NotFound::new);
        }
        // Vor einer offenen Nutzerentscheidung weder Bedarf noch Anlageschlüssel buchen.
        boolean known = Boolean.TRUE.equals(db.queryForObject("""
                SELECT EXISTS(SELECT 1 FROM shopping_item_intent WHERE actor_id=? AND creation_key=?)
                """, Boolean.class, actor, key));
        Destination target = known ? null : choose(household, input.name(), input.unit(), choice);
        Claim claim = reserve(actor, key, household, recipient, membership, input, choice);
        if (!claim.replay) {
            if (recipient != Recipient.ALL) insertPersonal(actor, owner, household, target.id,
                    new PrivateListItem(input.id(), target.name, input.quantity(), input.unit(), null), now);
            else db.update("""
                    INSERT INTO household_common_item(id,household_id,position_id,name,quantity,unit,created_at,created_by)
                    VALUES (?,?,?,?,?,?,?,?)
                    """, input.id(), household, target.id, target.name, input.quantity(), input.unit(), Timestamp.from(now), actor);
        }
        if (!claim.replay) ShoppingSync.changed(db,household);
        var item = db.query(SHARED + " WHERE id=?", HOUSEHOLD_ITEM, actor, household, household,
                claim.id).stream().findFirst().orElseThrow(KeyReused::new);
        if (item.recipient() != recipient) throw new KeyReused();
        if (!claim.hasOriginal) checkValues(input, item.name(), item.quantity(), item.unit());
        return new Created<>(claim.replay, item);
    }

    private void insertPersonal(UUID actor, UUID owner, UUID household, UUID position, PrivateListItem item, Instant now) {
        db.update("""
                INSERT INTO private_list_item(id,owner_id,household_id,position_id,name,quantity,unit,private_note,created_at,created_by)
                VALUES (?,?,?,?,?,?,?,?,?,?)
                """, item.id(), owner, household, position, item.name(), item.quantity(), item.unit(), item.privateNote(), Timestamp.from(now), actor);
    }

    private Claim reserve(UUID actor, UUID key, UUID household, Recipient recipient, UUID membership, PrivateListItem input, Choice choice) {
        if (key == null) return new Claim(input.id(),false,true);
        db.update(LEGACY_INTENT + " AND creation_key=? ON CONFLICT DO NOTHING", actor, key);
        int created = db.update("""
                INSERT INTO shopping_item_intent(actor_id,creation_key,household_id,recipient,result_id,
                        original_name,original_quantity,original_unit,placement,target_position,target_membership)
                VALUES (?,?,?,?,?,?,?,?,?,?,?) ON CONFLICT (actor_id,creation_key) DO NOTHING
                """, actor, key, household, recipient == Recipient.ALL ? "ALL" : "SELF", input.id(), input.name(), input.quantity(), input.unit(),
                choice.placement, choice.positionId, membership);
        if (created == 1) return new Claim(input.id(),false,true);
        var existing = db.queryForMap("""
                SELECT household_id,recipient,result_id,original_name,original_quantity,original_unit,placement,target_position,target_membership
                FROM shopping_item_intent WHERE actor_id=? AND creation_key=?
                """, actor, key);
        if (!Objects.equals(household, existing.get("household_id"))
                || !Objects.equals(membership, existing.get("target_membership"))
                || (recipient == Recipient.ALL) != "ALL".equals(existing.get("recipient")))
            throw new KeyReused();
        if (!Objects.equals(choice.placement, existing.get("placement"))
                || !Objects.equals(choice.positionId, existing.get("target_position"))) throw new KeyReused();
        boolean hasOriginal = existing.get("original_name") != null;
        if (hasOriginal) checkValues(input,(String)existing.get("original_name"),(BigDecimal)existing.get("original_quantity"),
                (String)existing.get("original_unit"));
        return new Claim((UUID) existing.get("result_id"),true,hasOriginal);
    }

    private static void checkValues(PrivateListItem input, String name, BigDecimal quantity, String unit) {
        if (!name.equals(input.name()) || input.quantity().compareTo(quantity) != 0 || !unit.equals(input.unit())) throw new KeyReused();
    }

    public void share(UUID actor, UUID household, UUID item, boolean share, Choice choice, UUID withdrawalKey) {
        lockPositions(actor, household);
        if (withdrawalKey != null) {
            var receipts = db.queryForList("""
                    SELECT household_id,item_id FROM shopping_share_withdrawal WHERE actor_id=? AND creation_key=?
                    """, actor, withdrawalKey);
            if (!receipts.isEmpty()) {
                var previous = receipts.getFirst();
                if (!household.equals(previous.get("household_id")) || !item.equals(previous.get("item_id"))) throw new KeyReused();
                return;
            }
        }
        var existing = db.queryForList("""
                SELECT household_id,quantity,name,unit,COALESCE(position_id,id) AS position_id
                FROM private_list_item WHERE id=? AND owner_id=?
                AND (household_id IS NULL OR household_id=?) FOR UPDATE
                """, item, actor, household);
        if (existing.isEmpty()) throw new NotFound();
        var current = existing.getFirst();
        if (share) {
            if (current.get("household_id") != null) {
                if (choice.positionId != null && !choice.positionId.equals(current.get("position_id")))
                    throw new PositionConflict("POSITION_CHANGED");
                return;
            }
            var target = choose(household, (String)current.get("name"), (String)current.get("unit"), choice);
            db.update("UPDATE private_list_item SET household_id=?,position_id=?,name=? WHERE id=?", household, target.id, target.name, item);
            ShoppingSync.reservationChanged(db,household,item);
            ShoppingSync.changed(db,household);
            return;
        }
        if (current.get("household_id") != null) {
            BigDecimal reserved = reserved(household, item);
            if (reserved.signum() > 0) {
                var open = ((BigDecimal) current.get("quantity")).subtract(reserved);
                if (open.signum() <= 0) throw new ItemReserved();
                // Die laufenden Körbe behalten ihre Bedarfs-ID; nur die freie Menge erhält einen privaten Eintrag.
                db.update("""
                        INSERT INTO private_list_item(id,owner_id,name,quantity,unit,private_note,created_at,created_by)
                        SELECT ?,owner_id,name,?,unit,private_note,created_at,created_by FROM private_list_item WHERE id=?
                        """, UUID.randomUUID(), open, item);
                db.update("UPDATE private_list_item SET quantity=? WHERE id=?", reserved, item);
            } else db.update("UPDATE private_list_item SET household_id=NULL,position_id=NULL WHERE id=?", item);
            ShoppingSync.reservationChanged(db,household,item);
            ShoppingSync.changed(db,household);
        }
        if (withdrawalKey != null) db.update("""
                INSERT INTO shopping_share_withdrawal(actor_id,creation_key,household_id,item_id) VALUES (?,?,?,?)
                """, actor, withdrawalKey, household, item);
    }

    private BigDecimal reserved(UUID household, UUID item) {
        return db.queryForObject("""
                SELECT COALESCE(SUM(i.quantity),0) FROM shopping_trip t JOIN shopping_trip_item i ON i.trip_id=t.id
                WHERE t.household_id=? AND t.status='OPEN' AND i.item_id=?
                """, BigDecimal.class, household, item);
    }

    public void rename(UUID actor, UUID household, UUID position, String name) {
        lockPositions(actor, household);
        int personal = db.update("UPDATE private_list_item SET name=? WHERE household_id=? AND COALESCE(position_id,id)=?",
                name, household, position);
        int common = db.update("UPDATE household_common_item SET name=? WHERE household_id=? AND COALESCE(position_id,id)=?",
                name, household, position);
        if (personal + common == 0) throw new NotFound();
        ShoppingSync.changed(db,household);
    }

    public void requireQuantityEditor(UUID actor, UUID household, UUID item) {
        lockPositions(actor, household);
        if (db.queryForList("""
                SELECT id FROM household_common_item WHERE household_id=? AND id=?
                UNION ALL
                SELECT p.id FROM private_list_item p JOIN household_member m ON m.household_id=p.household_id
                WHERE p.household_id=? AND p.id=? AND m.user_id=? AND (p.owner_id=m.user_id OR m.role='ADMIN')
                """, UUID.class,household,item,household,item,actor).isEmpty()) throw new NotFound();
    }

    public void openQuantity(UUID actor, UUID household, UUID item, BigDecimal open) {
        requireQuantityEditor(actor, household, item);
        storeOpen(household, item, open);
        ShoppingSync.changed(db,household);
    }

    private void storeOpen(UUID household, UUID item, BigDecimal open) {
        var total = reserved(household,item).add(open);
        if (total.signum() == 0) {
            db.update("DELETE FROM private_list_item WHERE household_id=? AND id=?", household, item);
            db.update("DELETE FROM household_common_item WHERE household_id=? AND id=?", household, item);
        } else {
            if (!PrivateListItem.validQuantity(total)) throw new PositionConflict("QUANTITY_LIMIT");
            db.update("UPDATE private_list_item SET quantity=? WHERE household_id=? AND id=?", total, household, item);
            db.update("UPDATE household_common_item SET quantity=? WHERE household_id=? AND id=?", total, household, item);
        }
    }

    public void removePosition(UUID actor, UUID household, UUID position) {
        lockPositions(actor, household);
        var shares = db.queryForList("""
                SELECT id FROM private_list_item WHERE household_id=? AND COALESCE(position_id,id)=?
                UNION ALL SELECT id FROM household_common_item WHERE household_id=? AND COALESCE(position_id,id)=?
                """, UUID.class,household,position,household,position);
        if (shares.isEmpty()) throw new NotFound();
        // Erst alle Rechte prüfen: NotFound darf in dieser Transaktion ohne Rollback beantwortet werden.
        shares.forEach(item -> requireQuantityEditor(actor,household,item));
        ShoppingSync.changed(db,household);
        for (UUID item : shares) {
            storeOpen(household,item,BigDecimal.ZERO);
            ShoppingSync.reservationChanged(db,household,item);
        }
    }

    public int countReservations(UUID household) {
        return db.queryForObject("""
                SELECT count(*) FROM shopping_trip t JOIN shopping_trip_item i ON i.trip_id=t.id
                WHERE t.household_id=? AND t.status='OPEN'
                """, Integer.class, household);
    }

    /** Der Auflösungsvorgang sperrt den Haushalt und prüft belegte Mengen vor dem Aufruf. */
    public void dissolveHousehold(UUID household) {
        if (countReservations(household) != 0) throw new ItemReserved();
        db.update("UPDATE private_list_item SET household_id=NULL,position_id=NULL WHERE household_id=?", household);
        db.update("DELETE FROM household_common_item WHERE household_id=?", household);
        db.update("DELETE FROM shopping_trip WHERE household_id=?", household);
        db.update("DELETE FROM shopping_item_intent WHERE household_id=?", household);
    }

    /** Der aufrufende Mitgliedschaftsvorgang hält die Zielmitgliedschaft bis zum Commit gesperrt. */
    public void transferDepartingShares(UUID household, UUID departing, UUID admin) {
        ShoppingSync.changed(db,household);
        db.update("""
                UPDATE shopping_trip t SET status='CANCELLED',open_slot=NULL,version=version+1
                WHERE household_id=? AND shopper_id=? AND status='OPEN' AND NOT admin_review
                AND NOT EXISTS (SELECT 1 FROM shopping_trip_item i WHERE i.trip_id=t.id)
                """, household, departing);
        db.update("""
                UPDATE shopping_trip SET admin_review=TRUE,review_group=id,version=version+1
                WHERE household_id=? AND shopper_id=? AND status='OPEN' AND NOT admin_review
                """, household, departing);
        db.update(LEGACY_INTENT + " AND household_id=? ON CONFLICT DO NOTHING", departing, household);
        db.update("""
                WITH reserved AS (
                    SELECT i.item_id,SUM(i.quantity) AS quantity FROM shopping_trip t
                    JOIN shopping_trip_item i ON i.trip_id=t.id WHERE t.household_id=? AND t.status='OPEN'
                    GROUP BY i.item_id
                )
                INSERT INTO private_list_item(id,owner_id,created_by,name,quantity,unit,private_note,created_at)
                SELECT gen_random_uuid(),p.owner_id,p.created_by,p.name,p.quantity-COALESCE(r.quantity,0),p.unit,p.private_note,p.created_at
                FROM private_list_item p LEFT JOIN reserved r ON r.item_id=p.id
                WHERE p.household_id=? AND p.owner_id=? AND p.quantity>COALESCE(r.quantity,0)
                """, household, household, departing);
        db.update("""
                UPDATE private_list_item SET owner_id=?,private_note=NULL,creation_key=NULL
                WHERE household_id=? AND owner_id=?
                """, admin, household, departing);
    }
}
