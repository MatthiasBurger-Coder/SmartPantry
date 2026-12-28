package de.smartpantry.http;

import de.smartpantry.shopping.JdbcShoppingLists;
import jakarta.servlet.http.HttpServletRequest;
import jakarta.servlet.http.HttpServletResponse;
import java.util.Map;
import java.util.Set;
import java.util.UUID;
import org.springframework.http.ResponseEntity;
import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.web.bind.annotation.*;

@RestController
@RequestMapping("/api/v1/me/household/dissolution")
class HouseholdDissolution {
    record Preview(UUID id, String name, int memberCount, int personalItemCount, int commonItemCount,
                   int reservationCount, String version) {}
    private record AdminHousehold(UUID id, String name, UUID creationKey) {}

    private final Sessions sessions;
    private final JdbcTemplate db;
    private final JdbcShoppingLists lists;

    HouseholdDissolution(Sessions sessions, JdbcTemplate db, JdbcShoppingLists lists) {
        this.sessions = sessions;
        this.db = db;
        this.lists = lists;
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

    private Preview preview(AdminHousehold home) {
        // xmin identifiziert die sichtbare PostgreSQL-Zeilenversion. Auch eine Änderung bei gleicher
        // Zeilenzahl (etwa eine andere Menge oder derselbe Artikel für eine andere Person) zählt.
        int reserved = lists.countReservations(home.id());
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
                row.getInt("common"),reserved,AccessLimits.hash(row.getString("state"))),
                home.id(),home.id(),home.id(),home.id(),home.id(),home.id(),home.id());
    }

    @GetMapping
    ResponseEntity<?> preview(HttpServletRequest request, HttpServletResponse response) {
        return sessions.authenticated(request,response,(owner,now) -> {
            var home = lock(owner);
            return home == null ? ResponseEntity.status(403).build() : ResponseEntity.ok(preview(home));
        });
    }

    @PostMapping
    ResponseEntity<?> confirm(HttpServletRequest request, HttpServletResponse response) {
        return sessions.authenticated(request,response,(owner,now) -> {
            var body = JsonInput.read(request);
            if (!body.propertyNames().equals(Set.of("id","version","confirm")) || !body.get("id").isString()
                    || !body.get("version").isString() || !body.get("confirm").isBoolean() || !body.get("confirm").asBoolean())
                return JsonInput.error(400);
            UUID id = JsonInput.pathId(body.get("id").asString());
            String version = body.get("version").asString();
            if (!version.matches("[0-9a-f]{64}")) return JsonInput.error(400);
            String receipt = AccessLimits.hash(id + "/" + version);
            db.queryForObject("SELECT id FROM user_account WHERE id=? FOR NO KEY UPDATE",UUID.class,owner);
            var home = lock(owner);
            if (Boolean.TRUE.equals(db.queryForObject("""
                    SELECT EXISTS(SELECT 1 FROM account_household_receipt WHERE owner_id=? AND confirmed_request=?)
                    """,Boolean.class,owner,receipt))) return ResponseEntity.noContent().build();
            if (home == null || !home.id().equals(id)) return ResponseEntity.status(403).build();
            var current = preview(home);
            if (current.reservationCount() > 0) return conflict("ACTIVE_PURCHASES");
            if (!current.version().equals(version)) return conflict("DISSOLUTION_CHANGED");
            lists.dissolveHousehold(id);
            db.update("DELETE FROM household_member WHERE household_id=?",id);
            db.update("DELETE FROM household WHERE id=?",id);
            db.update("INSERT INTO account_household_receipt(owner_id,confirmed_request,creation_key) VALUES(?,?,?)",
                    owner,receipt,home.creationKey());
            return ResponseEntity.noContent().build();
        });
    }

    private ResponseEntity<?> conflict(String code) {
        return ResponseEntity.status(409).body(Map.of("code",code));
    }
}
