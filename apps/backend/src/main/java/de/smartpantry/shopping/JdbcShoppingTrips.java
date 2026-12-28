package de.smartpantry.shopping;

import java.math.BigDecimal;
import java.util.ArrayList;
import java.util.LinkedHashMap;
import java.util.List;
import java.util.Map;
import java.util.UUID;
import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.jdbc.core.ResultSetExtractor;
import org.springframework.stereotype.Repository;
import org.springframework.transaction.annotation.Propagation;
import org.springframework.transaction.annotation.Transactional;

@Repository
@Transactional(propagation = Propagation.MANDATORY, noRollbackFor = JdbcShoppingTrips.Problem.class)
public class JdbcShoppingTrips {
    public record Line(UUID itemId, String name, String unit, BigDecimal quantity, String ownerName) {}
    public record Trip(UUID id, String shopperName, boolean mine, String status, long version, List<Line> items,
            @com.fasterxml.jackson.annotation.JsonInclude(com.fasterxml.jackson.annotation.JsonInclude.Include.NON_NULL) String notice) {}
    public record Start(boolean created, Trip trip) {}
    public static final class Problem extends RuntimeException {
        public Problem(String code) { super(code); }
    }
    private record Demand(UUID id, BigDecimal quantity, String name, String unit, String ownerName, boolean common) {}
    private final JdbcTemplate db;
    public JdbcShoppingTrips(JdbcTemplate db) { this.db = db; }

    private void access(UUID actor, UUID household) {
        if (!JdbcShoppingLists.lockMember(db, actor, household)) throw new Problem("NOT_FOUND");
    }

    private static final String TRIPS = """
            SELECT t.id,t.shopper_id,t.status,t.version,a.display_name,i.item_id,i.name,i.unit,i.quantity,i.owner_name
            FROM shopping_trip t JOIN user_account a ON a.id=t.shopper_id
            LEFT JOIN shopping_trip_item i ON i.trip_id=t.id WHERE t.household_id=?
            """;

    private ResultSetExtractor<List<Trip>> collect(UUID actor) {
        return rows -> {
            Map<UUID, Trip> trips = new LinkedHashMap<>();
            while (rows.next()) {
                var id = rows.getObject("id", UUID.class);
                var trip = trips.get(id);
                if (trip == null) {
                    trip = new Trip(id, rows.getString("display_name"), actor.equals(rows.getObject("shopper_id", UUID.class)),
                            rows.getString("status"), rows.getLong("version"), new ArrayList<>(), null);
                    trips.put(id, trip);
                }
                var item = rows.getObject("item_id", UUID.class);
                if (item != null) trip.items.add(new Line(item, rows.getString("name"), rows.getString("unit"),
                        rows.getBigDecimal("quantity"), rows.getString("owner_name")));
            }
            return List.copyOf(trips.values());
        };
    }

    public List<Trip> open(UUID actor, UUID household) {
        access(actor, household);
        return db.query(TRIPS + " AND t.status='OPEN' ORDER BY t.id,i.item_id", collect(actor), household);
    }

    private Trip load(UUID actor, UUID household, UUID id) {
        return db.query(TRIPS + " AND t.id=? AND (t.status='OPEN' OR t.shopper_id=?) ORDER BY i.item_id",
                collect(actor), household, id, actor).stream().findFirst().orElseThrow(() -> new Problem("NOT_FOUND"));
    }

    public Trip get(UUID actor, UUID household, UUID id) {
        access(actor, household);
        return load(actor, household, id);
    }

    public Start start(UUID actor, UUID household, UUID key) {
        access(actor, household);
        var previous = db.queryForList("""
                SELECT id FROM shopping_trip WHERE household_id=? AND shopper_id=? AND COALESCE(creation_key,id)=?
                """, UUID.class, household, actor, key);
        if (!previous.isEmpty()) return new Start(false, load(actor, household, previous.getFirst()));
        UUID id = UUID.randomUUID();
        var inserted = db.update("""
                INSERT INTO shopping_trip(id,household_id,shopper_id,creation_key,status,open_slot) VALUES (?,?,?,?,'OPEN',TRUE)
                ON CONFLICT DO NOTHING
                """, id, household, actor, key);
        if (inserted == 0) throw new Problem("ACTIVE_TRIP");
        return new Start(true, load(actor, household, id));
    }

    private Trip own(UUID actor, UUID household, UUID id) {
        Trip trip = get(actor, household, id);
        if (!trip.mine) throw new Problem("NOT_FOUND");
        return trip;
    }

    private Demand lock(UUID household, UUID id) {
        var personal = db.query("""
                SELECT p.id,p.quantity,p.name,p.unit,a.display_name FROM private_list_item p
                JOIN user_account a ON a.id=p.owner_id WHERE p.id=? AND p.household_id=? FOR UPDATE OF p
                """, (r, n) -> new Demand(id, r.getBigDecimal("quantity"), r.getString("name"), r.getString("unit"),
                r.getString("display_name"), false), id, household);
        if (!personal.isEmpty()) return personal.getFirst();
        return db.query("SELECT quantity,name,unit FROM household_common_item WHERE id=? AND household_id=? FOR UPDATE",
                (r, n) -> new Demand(id, r.getBigDecimal("quantity"), r.getString("name"), r.getString("unit"), null, true),
                id, household).stream().findFirst().orElseThrow(() -> new Problem("NOT_FOUND"));
    }

    public Trip set(UUID actor, UUID household, UUID id, UUID item, BigDecimal value, Long expectedVersion) {
        Trip trip = own(actor, household, id);
        if (!trip.status.equals("OPEN")) throw new Problem("TRIP_CLOSED");
        var demand = lock(household, item);
        var current = trip.items.stream().filter(line -> line.itemId.equals(item)).map(Line::quantity)
                .findFirst().orElse(BigDecimal.ZERO);
        if (current.compareTo(value) == 0) {
            if (value.signum() == 0) return trip;
            return new Trip(trip.id, trip.shopperName, trip.mine, trip.status, trip.version, trip.items, "ALREADY_MARKED");
        }
        if (expectedVersion != null && expectedVersion != trip.version) throw new Problem("TRIP_CHANGED");
        BigDecimal taken = db.queryForObject("""
                SELECT COALESCE(SUM(i.quantity),0) FROM shopping_trip_item i JOIN shopping_trip t ON t.id=i.trip_id
                WHERE i.item_id=? AND t.id<>? AND t.household_id=? AND t.status='OPEN'
                """, BigDecimal.class, item, id, household);
        if (taken.add(value).compareTo(demand.quantity) > 0) throw new Problem("QUANTITY_UNAVAILABLE");
        if (value.signum() == 0) db.update("DELETE FROM shopping_trip_item WHERE trip_id=? AND item_id=?", id, item);
        else db.update("""
                INSERT INTO shopping_trip_item(trip_id,item_id,quantity,name,unit,owner_name) VALUES (?,?,?,?,?,?)
                ON CONFLICT (trip_id,item_id) DO UPDATE SET quantity=EXCLUDED.quantity
                """, id, item, value, demand.name, demand.unit, demand.ownerName);
        db.update("UPDATE shopping_trip SET version=version+1 WHERE id=?", id);
        return load(actor, household, id);
    }

    public void discard(UUID actor, UUID household, UUID id) {
        Trip trip = own(actor, household, id);
        if (trip.status.equals("CANCELLED")) return;
        if (!trip.status.equals("OPEN")) throw new Problem("TRIP_CLOSED");
        db.update("DELETE FROM shopping_trip_item WHERE trip_id=?", id);
        finishStatus(id, "CANCELLED");
    }

    public Trip complete(UUID actor, UUID household, UUID id, long expectedVersion, Map<UUID, BigDecimal> selected) {
        Trip trip = own(actor, household, id);
        if (trip.status.equals("COMPLETED") && expectedVersion == trip.version - 1
                && selected.size() == trip.items.size() && trip.items.stream().allMatch(line ->
                selected.containsKey(line.itemId) && selected.get(line.itemId).compareTo(line.quantity) == 0)) return trip;
        if (!trip.status.equals("OPEN")) throw new Problem("TRIP_CLOSED");
        if (expectedVersion != trip.version) throw new Problem("TRIP_CHANGED");
        Map<UUID, Demand> demands = new LinkedHashMap<>();
        // Stabile Sperrreihenfolge, auch wenn zwei Personen dieselben Artikel in umgekehrter Reihenfolge auswählen.
        for (Line line : trip.items) {
            BigDecimal amount = selected.get(line.itemId);
            if (amount == null) continue;
            Demand demand = lock(household, line.itemId);
            if (amount.compareTo(line.quantity) > 0 || amount.compareTo(demand.quantity) > 0)
                throw new Problem("TRIP_CHANGED");
            demands.put(line.itemId, demand);
        }
        if (demands.size() != selected.size()) throw new Problem("TRIP_CHANGED");
        for (Line line : trip.items) {
            var value = selected.get(line.itemId);
            if (value == null) {
                db.update("DELETE FROM shopping_trip_item WHERE trip_id=? AND item_id=?", id, line.itemId);
            } else {
                var demand = demands.get(line.itemId);
                String table = demand.common ? "household_common_item" : "private_list_item";
                if (demand.quantity.compareTo(value) == 0) db.update("DELETE FROM " + table + " WHERE id=?", line.itemId);
                else db.update("UPDATE " + table + " SET quantity=quantity-? WHERE id=?", value, line.itemId);
                db.update("UPDATE shopping_trip_item SET quantity=? WHERE trip_id=? AND item_id=?", value, id, line.itemId);
            }
        }
        finishStatus(id, "COMPLETED");
        return load(actor, household, id);
    }

    private void finishStatus(UUID id, String status) {
        db.update("UPDATE shopping_trip SET status=?,open_slot=NULL,version=version+1 WHERE id=?", status, id);
    }
}
