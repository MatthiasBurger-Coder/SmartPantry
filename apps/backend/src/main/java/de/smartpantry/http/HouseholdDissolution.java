package de.smartpantry.http;

import de.smartpantry.shopping.JdbcShoppingLists;
import de.smartpantry.shopping.JdbcShoppingTrips;
import de.smartpantry.shopping.JdbcShoppingTrips.Decision;
import de.smartpantry.shopping.JdbcShoppingTrips.Trip;
import jakarta.servlet.http.HttpServletRequest;
import jakarta.servlet.http.HttpServletResponse;
import java.util.Map;
import java.util.List;
import java.util.TreeMap;
import java.math.BigDecimal;
import java.util.Set;
import java.util.UUID;
import org.springframework.http.ResponseEntity;
import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.web.bind.annotation.*;
import tools.jackson.databind.JsonNode;

@RestController
@RequestMapping("/api/v1/me/household")
class HouseholdDissolution {
    record Preview(UUID id, String name, int memberCount, int personalItemCount, int commonItemCount,
                   int reservationCount, String version, List<Trip> trips) {}
    private record AdminHousehold(UUID id, String name, UUID creationKey) {}

    private final Sessions sessions;
    private final JdbcTemplate db;
    private final JdbcShoppingLists lists;
    private final JdbcShoppingTrips purchases;

    HouseholdDissolution(Sessions sessions, JdbcTemplate db, JdbcShoppingLists lists, JdbcShoppingTrips purchases) {
        this.sessions = sessions;
        this.db = db;
        this.lists = lists;
        this.purchases = purchases;
    }

    private AdminHousehold lock(UUID owner) {
        var homes = db.query("""
                SELECT h.id,h.name,h.creation_key FROM household h JOIN household_member m ON m.household_id=h.id
                WHERE m.user_id=? AND m.role='ADMIN' FOR NO KEY UPDATE OF h
                """, (row,index) -> new AdminHousehold(row.getObject("id",UUID.class),
                row.getString("name"),row.getObject("creation_key",UUID.class)),owner);
        if (homes.isEmpty()) return null;
        var home = homes.getFirst();
        // Listenoperationen, Beitritt und Austritt verwenden dieselben Mitgliedschafts-/Haushaltssperren.
        db.queryForList("SELECT user_id FROM household_member WHERE household_id=? ORDER BY user_id FOR UPDATE",
                UUID.class,home.id());
        return home;
    }

    private Preview preview(UUID owner, AdminHousehold home) {
        // xmin identifiziert die sichtbare PostgreSQL-Zeilenversion. Auch eine Änderung bei gleicher
        // Zeilenzahl (etwa eine andere Menge oder derselbe Artikel für eine andere Person) zählt.
        int reserved = lists.countReservations(home.id());
        var trips = purchases.reviewTrips(owner, home.id(), false);
        return db.queryForObject("""
                WITH revisions(kind,identity,revision) AS (
                    SELECT 'h',h.id::text,h.xmin::text FROM household h WHERE h.id=?
                    UNION ALL SELECT 'm',m.user_id::text,m.xmin::text FROM household_member m WHERE m.household_id=?
                    UNION ALL SELECT 'p',p.id::text,p.xmin::text FROM private_list_item p WHERE p.household_id=?
                    UNION ALL SELECT 'c',c.id::text,c.xmin::text FROM household_common_item c WHERE c.household_id=?
                    UNION ALL SELECT 'i',i.id::text,i.xmin::text FROM household_invitation i WHERE i.household_id=?
                    UNION ALL SELECT 't',t.id::text,t.xmin::text FROM shopping_trip t WHERE t.household_id=?
                    UNION ALL SELECT 'r',r.trip_id::text || '/' || r.item_id::text,r.xmin::text
                        FROM shopping_trip_item r JOIN shopping_trip t ON t.id=r.trip_id WHERE t.household_id=?
                ) SELECT count(*) FILTER (WHERE kind='m') AS members,
                         count(*) FILTER (WHERE kind='p') AS personal,
                         count(*) FILTER (WHERE kind='c') AS common,
                         string_agg(kind || ':' || identity || ':' || revision, '|' ORDER BY kind,identity) AS state
                  FROM revisions
                """, (row,index) -> new Preview(home.id(),home.name(),row.getInt("members"),row.getInt("personal"),
                row.getInt("common"),reserved,AccessLimits.hash(row.getString("state")),trips),
                home.id(),home.id(),home.id(),home.id(),home.id(),home.id(),home.id());
    }

    @GetMapping("/dissolution")
    ResponseEntity<?> preview(HttpServletRequest request, HttpServletResponse response) {
        return sessions.authenticated(request,response,(owner,now) -> {
            var home = lock(owner);
            return home == null ? ResponseEntity.status(403).build() : ResponseEntity.ok(preview(owner,home));
        });
    }

    @PostMapping("/dissolution")
    ResponseEntity<?> confirm(HttpServletRequest request, HttpServletResponse response) {
        return sessions.authenticated(request,response,(owner,now) -> {
            var body = JsonInput.read(request);
            if (!Set.of("id","version","confirm","decisions").containsAll(body.propertyNames()) || !body.path("id").isString()
                    || !body.path("version").isString() || !body.path("confirm").isBoolean() || !body.get("confirm").asBoolean())
                return JsonInput.error(400);
            UUID id = JsonInput.pathId(body.get("id").asString());
            String version = body.get("version").asString();
            if (!version.matches("[0-9a-f]{64}")) return JsonInput.error(400);
            Map<UUID, Decision> decisions = new TreeMap<>();
            if (body.has("decisions")) {
                if (!body.path("decisions").isArray()) throw new JsonInput.Invalid(400);
                for (var entry : body.path("decisions")) {
                    if (!entry.isObject() || !entry.propertyNames().equals(Set.of("tripId","version","items")) || !entry.path("tripId").isString())
                        throw new JsonInput.Invalid(400);
                    UUID trip = JsonInput.pathId(entry.get("tripId").asString());
                    if (decisions.put(trip, decision(trip,entry)) != null) throw new JsonInput.Invalid(400);
                }
            }
            String receipt = AccessLimits.hash(id + "/" + version + (decisions.isEmpty() ? "" : "/" + decisions));
            db.queryForObject("SELECT id FROM user_account WHERE id=? FOR NO KEY UPDATE",UUID.class,owner);
            var home = lock(owner);
            if (Boolean.TRUE.equals(db.queryForObject("""
                    SELECT EXISTS(SELECT 1 FROM account_household_receipt WHERE owner_id=? AND confirmed_request=?)
                    """,Boolean.class,owner,receipt))) return ResponseEntity.noContent().build();
            if (home == null || !home.id().equals(id)) return ResponseEntity.status(403).build();
            var current = preview(owner,home);
            if (!current.version().equals(version)) return conflict("DISSOLUTION_CHANGED");
            var marked = current.trips.stream().filter(trip -> !trip.items().isEmpty()).toList();
            if (marked.size() != decisions.size() || marked.stream().anyMatch(trip ->
                    !decisions.containsKey(trip.id()) || !decisions.get(trip.id()).matches(trip))) return conflict("ACTIVE_PURCHASES");
            for (var trip : marked) purchases.applyReview(id,trip,decisions.get(trip.id()),null,true);
            lists.dissolveHousehold(id);
            db.update("DELETE FROM household_member WHERE household_id=?",id);
            db.update("DELETE FROM household WHERE id=?",id);
            db.update("INSERT INTO account_household_receipt(owner_id,confirmed_request,creation_key) VALUES(?,?,?)",
                    owner,receipt,home.creationKey());
            return ResponseEntity.noContent().build();
        });
    }

    @GetMapping("/purchase-reviews")
    ResponseEntity<?> departed(HttpServletRequest request, HttpServletResponse response) {
        return sessions.authenticated(request,response,(owner,now) -> {
            var home = lock(owner);
            return home == null ? ResponseEntity.status(403).build()
                    : ResponseEntity.ok(purchases.reviewTrips(owner,home.id(),true));
        });
    }

    @PostMapping("/purchase-reviews/{tripId}")
    ResponseEntity<?> review(@PathVariable String tripId, HttpServletRequest request, HttpServletResponse response) {
        return sessions.authenticated(request,response,(owner,now) -> {
            var home = lock(owner);
            if (home == null) return ResponseEntity.status(403).build();
            UUID id = JsonInput.pathId(tripId);
            var input = JsonInput.read(request);
            if (!input.propertyNames().equals(Set.of("version","items"))) throw new JsonInput.Invalid(400);
            var decision = decision(id,input);
            String receipt = AccessLimits.hash(decision.toString());
            if (purchases.reviewed(home.id(),id,receipt)) return ResponseEntity.noContent().build();
            var pending = purchases.reviewTrips(owner,home.id(),true).stream().filter(trip -> trip.id().equals(id)).findFirst();
            if (pending.isEmpty()) return ResponseEntity.notFound().build();
            if (!decision.matches(pending.get())) return conflict("TRIP_CHANGED");
            purchases.applyReview(home.id(),pending.get(),decision,receipt,false);
            return ResponseEntity.noContent().build();
        });
    }

    private Decision decision(UUID trip, JsonNode body) {
        if (!body.path("items").isArray() || body.path("items").isEmpty()) throw new JsonInput.Invalid(400);
        Map<UUID,BigDecimal> amounts = new TreeMap<>();
        for (var line : body.path("items")) {
            if (!line.isObject() || !line.propertyNames().equals(Set.of("itemId","quantity")) || !line.path("itemId").isString())
                throw new JsonInput.Invalid(400);
            var id = JsonInput.pathId(line.get("itemId").asString());
            var quantity = ShoppingTrips.quantity(line.path("quantity"),true).stripTrailingZeros();
            if (amounts.put(id,quantity)!=null) throw new JsonInput.Invalid(400);
        }
        return new Decision(trip,ShoppingTrips.version(body.path("version")),amounts);
    }

    private ResponseEntity<?> conflict(String code) {
        return ResponseEntity.status(409).body(Map.of("code",code));
    }
}
