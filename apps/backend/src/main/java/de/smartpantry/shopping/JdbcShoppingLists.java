package de.smartpantry.shopping;

import com.fasterxml.jackson.annotation.JsonInclude;
import java.math.BigDecimal;
import java.sql.Timestamp;
import java.time.Instant;
import java.util.List;
import java.util.Objects;
import java.util.Optional;
import java.util.UUID;
import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.jdbc.core.RowMapper;
import org.springframework.stereotype.Repository;
import org.springframework.transaction.annotation.Propagation;
import org.springframework.transaction.annotation.Transactional;

@Repository
@Transactional(propagation = Propagation.MANDATORY, noRollbackFor = {JdbcShoppingLists.NotFound.class,
        JdbcShoppingLists.KeyReused.class, JdbcShoppingLists.ItemReserved.class})
public class JdbcShoppingLists {
    public enum Recipient { SELF, ALL, MEMBER }
    public record PersonalItem(UUID id, String name, BigDecimal quantity, String unit, String privateNote,
            @JsonInclude(JsonInclude.Include.NON_NULL) UUID householdId,
            @JsonInclude(JsonInclude.Include.NON_NULL) String householdName) {}
    public record HouseholdItem(UUID id, String name, BigDecimal quantity, String unit, Recipient recipient, String ownerName) {}
    public record Created<T>(boolean replay, T item) {}
    public static final class KeyReused extends RuntimeException {}
    public static final class NotFound extends RuntimeException {}
    public static final class ItemReserved extends RuntimeException {}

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
                SELECT p.id,p.name,p.quantity,p.unit,p.created_at,a.display_name AS owner_name,
                       CASE WHEN p.owner_id=? THEN 'SELF' ELSE 'MEMBER' END AS recipient
                FROM private_list_item p JOIN user_account a ON a.id=p.owner_id WHERE p.household_id=?
                UNION ALL
                SELECT c.id,c.name,c.quantity,c.unit,c.created_at,NULL,'ALL'
                FROM household_common_item c WHERE c.household_id=?
            ) items
            """;
    private static final RowMapper<HouseholdItem> HOUSEHOLD_ITEM = (row, index) -> new HouseholdItem(
            row.getObject("id", UUID.class), row.getString("name"), row.getBigDecimal("quantity"), row.getString("unit"),
            Recipient.valueOf(row.getString("recipient")), row.getString("owner_name"));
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

    // FOR SHARE lässt unabhängige Einkäufe zu und wartet auf Austritt oder Auflösung (FOR NO KEY UPDATE).
    static boolean lockMember(JdbcTemplate db, UUID actor, UUID household) {
        var homes = db.queryForList("""
                SELECT h.id FROM household h JOIN household_member m ON m.household_id=h.id
                WHERE h.id=? AND m.user_id=? FOR SHARE OF h
                """, UUID.class, household, actor);
        return !homes.isEmpty() && !db.queryForList("""
                SELECT user_id FROM household_member WHERE user_id=? AND household_id=? FOR UPDATE
                """, UUID.class, actor, household).isEmpty();
    }

    private void requireMember(UUID actor, UUID household) {
        if (!lockMember(db, actor, household)) throw new NotFound();
    }

    public Created<PersonalItem> addPrivate(UUID actor, UUID key, PrivateListItem input, Instant now) {
        Optional<UUID> replay = reserve(actor, key, null, Recipient.SELF, input.id());
        if (replay.isEmpty()) insertPersonal(actor, null, input, now);
        UUID id = replay.orElse(input.id());
        var item = db.query(PERSONAL + " AND p.id=?", PERSONAL_ITEM, actor, id).stream()
                .findFirst().orElseThrow(KeyReused::new);
        checkInput(input, item.name(), item.quantity(), item.unit(), item.privateNote());
        return new Created<>(replay.isPresent(), item);
    }

    public Created<HouseholdItem> addHousehold(UUID actor, UUID household, UUID key, Recipient recipient,
            PrivateListItem input, Instant now) {
        requireMember(actor, household);
        Optional<UUID> replay = reserve(actor, key, household, recipient, input.id());
        if (replay.isEmpty()) {
            if (recipient == Recipient.SELF) insertPersonal(actor, household, input, now);
            else db.update("""
                    INSERT INTO household_common_item(id,household_id,name,quantity,unit,created_at)
                    VALUES (?,?,?,?,?,?)
                    """, input.id(), household, input.name(), input.quantity(), input.unit(), Timestamp.from(now));
        }
        var item = db.query(SHARED + " WHERE id=?", HOUSEHOLD_ITEM, actor, household, household,
                replay.orElse(input.id())).stream().findFirst().orElseThrow(KeyReused::new);
        if (item.recipient() != recipient) throw new KeyReused();
        checkInput(input, item.name(), item.quantity(), item.unit(), null);
        return new Created<>(replay.isPresent(), item);
    }

    private void insertPersonal(UUID actor, UUID household, PrivateListItem item, Instant now) {
        db.update("""
                INSERT INTO private_list_item(id,owner_id,household_id,name,quantity,unit,private_note,created_at)
                VALUES (?,?,?,?,?,?,?,?)
                """, item.id(), actor, household, item.name(), item.quantity(), item.unit(), item.privateNote(), Timestamp.from(now));
    }

    private Optional<UUID> reserve(UUID actor, UUID key, UUID household, Recipient recipient, UUID resultId) {
        if (key == null) return Optional.empty();
        db.update(LEGACY_INTENT + " AND creation_key=? ON CONFLICT DO NOTHING", actor, key);
        int created = db.update("""
                INSERT INTO shopping_item_intent(actor_id,creation_key,household_id,recipient,result_id)
                VALUES (?,?,?,?,?) ON CONFLICT (actor_id,creation_key) DO NOTHING
                """, actor, key, household, recipient.name(), resultId);
        if (created == 1) return Optional.empty();
        var existing = db.queryForMap("""
                SELECT household_id,recipient,result_id FROM shopping_item_intent WHERE actor_id=? AND creation_key=?
                """, actor, key);
        if (!Objects.equals(household, existing.get("household_id")) || !recipient.name().equals(existing.get("recipient")))
            throw new KeyReused();
        return Optional.of((UUID) existing.get("result_id"));
    }

    private static void checkInput(PrivateListItem input, String name, BigDecimal quantity, String unit, String note) {
        if (!name.equals(input.name()) || input.quantity().compareTo(quantity) != 0 || !unit.equals(input.unit())
                || !Objects.equals(note, input.privateNote())) throw new KeyReused();
    }

    public void share(UUID actor, UUID household, UUID item, boolean share) {
        requireMember(actor, household);
        var existing = db.queryForList("""
                SELECT household_id,quantity FROM private_list_item WHERE id=? AND owner_id=?
                AND (household_id IS NULL OR household_id=?) FOR UPDATE
                """, item, actor, household);
        if (existing.isEmpty()) throw new NotFound();
        UUID target = share ? household : null;
        if (Objects.equals(existing.getFirst().get("household_id"), target)) return;
        if (!share) {
            BigDecimal reserved = db.queryForObject("""
                    SELECT COALESCE(SUM(i.quantity),0) FROM shopping_trip t JOIN shopping_trip_item i ON i.trip_id=t.id
                    WHERE t.household_id=? AND t.status='OPEN' AND i.item_id=?
                    """, BigDecimal.class, household, item);
            if (reserved.signum() > 0) {
                var open = ((BigDecimal) existing.getFirst().get("quantity")).subtract(reserved);
                if (open.signum() <= 0) throw new ItemReserved();
                // Die laufenden Körbe behalten ihre Bedarfs-ID; nur die freie Menge erhält einen privaten Eintrag.
                db.update("""
                        INSERT INTO private_list_item(id,owner_id,name,quantity,unit,private_note,created_at)
                        SELECT ?,owner_id,name,?,unit,private_note,created_at FROM private_list_item WHERE id=?
                        """, UUID.randomUUID(), open, item);
                db.update("UPDATE private_list_item SET quantity=? WHERE id=?", reserved, item);
                return;
            }
        }
        db.update("UPDATE private_list_item SET household_id=? WHERE id=?", target, item);
    }

    public int countReservedShares(UUID household, UUID departing) {
        return db.queryForObject("""
                SELECT count(*) FROM shopping_trip t JOIN shopping_trip_item i ON i.trip_id=t.id
                LEFT JOIN private_list_item p ON p.id=i.item_id
                WHERE t.household_id=? AND t.status='OPEN' AND (t.shopper_id=? OR p.owner_id=?)
                """, Integer.class, household, departing, departing);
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
        db.update("UPDATE private_list_item SET household_id=NULL WHERE household_id=?", household);
        db.update("DELETE FROM household_common_item WHERE household_id=?", household);
        db.update("DELETE FROM shopping_trip WHERE household_id=?", household);
        db.update("DELETE FROM shopping_item_intent WHERE household_id=?", household);
    }

    /** Der aufrufende Mitgliedschaftsvorgang hält die Zielmitgliedschaft bis zum Commit gesperrt. */
    public void transferDepartingShares(UUID household, UUID departing, UUID admin, boolean removed) {
        if (countReservedShares(household, departing) != 0) throw new ItemReserved();
        db.update("UPDATE shopping_trip SET status='CANCELLED',open_slot=NULL,version=version+1 WHERE household_id=? AND shopper_id=? AND status='OPEN'", household, departing);
        db.update(LEGACY_INTENT + " AND household_id=? ON CONFLICT DO NOTHING", departing, household);
        if (removed) {
            db.update("""
                    INSERT INTO private_list_item(id,owner_id,name,quantity,unit,private_note,created_at)
                    SELECT gen_random_uuid(),owner_id,name,quantity,unit,private_note,created_at
                    FROM private_list_item WHERE household_id=? AND owner_id=?
                    """, household, departing);
        }
        db.update("""
                UPDATE private_list_item SET owner_id=?,private_note=NULL,creation_key=NULL
                WHERE household_id=? AND owner_id=?
                """, admin, household, departing);
    }
}
