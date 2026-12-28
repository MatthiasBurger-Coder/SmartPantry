package de.smartpantry.http;

import de.smartpantry.household.Household;
import de.smartpantry.shopping.JdbcShoppingLists;
import jakarta.servlet.http.HttpServletRequest;
import jakarta.servlet.http.HttpServletResponse;
import java.util.List;
import java.util.Map;
import java.util.UUID;
import org.springframework.http.ResponseEntity;
import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.web.bind.annotation.*;

@RestController
@RequestMapping("/api/v1/me/household")
class HouseholdMembers {
    record Member(UUID id, String displayName, String role) {}
    record Details(UUID id, String name, String personalName, String role, UUID membershipId, List<Member> members) {}
    private record Access(UUID household, UUID membership, String role) {}

    private final Sessions sessions;
    private final JdbcTemplate db;
    private final JdbcShoppingLists lists;

    HouseholdMembers(Sessions sessions, JdbcTemplate db, JdbcShoppingLists lists) {
        this.sessions = sessions;
        this.db = db;
        this.lists = lists;
    }

    // Änderungen der Zugehörigkeit sperren zuerst den Haushalt und danach die Mitgliedschaft.
    private Access access(UUID owner) {
        var households = db.queryForList("""
                SELECT h.id FROM household h JOIN household_member m ON m.household_id=h.id
                WHERE m.user_id=? FOR NO KEY UPDATE OF h
                """, UUID.class, owner);
        if (households.isEmpty()) return null;
        return db.query("""
                SELECT household_id, COALESCE(membership_id,user_id) AS membership, role FROM household_member
                WHERE user_id=? AND household_id=? FOR UPDATE
                """, (row, index) -> new Access(row.getObject("household_id", UUID.class),
                row.getObject("membership", UUID.class), row.getString("role")), owner, households.getFirst())
                .stream().findFirst().orElse(null);
    }

    private Details details(UUID owner, Access access) {
        var members = db.query("""
                SELECT COALESCE(m.membership_id,m.user_id) AS membership,a.display_name,m.role
                FROM household_member m JOIN user_account a ON a.id=m.user_id
                WHERE m.household_id=? ORDER BY m.role,a.display_name,m.user_id
                """, (row, index) -> new Member(row.getObject("membership", UUID.class),
                row.getString("display_name"), row.getString("role")), access.household());
        return db.queryForObject("""
                SELECT h.name,m.personal_name FROM household h JOIN household_member m ON m.household_id=h.id
                WHERE h.id=? AND m.user_id=?
                """, (row, index) -> new Details(access.household(), row.getString("name"),
                row.getString("personal_name"), access.role(), access.membership(), members), access.household(), owner);
    }

    @GetMapping("/details")
    ResponseEntity<?> read(HttpServletRequest request, HttpServletResponse response) {
        return sessions.authenticated(request, response, (owner, now) -> {
            var access = access(owner);
            return access == null ? ResponseEntity.status(403).build() : ResponseEntity.ok(details(owner, access));
        });
    }

    @PatchMapping
    ResponseEntity<?> rename(HttpServletRequest request, HttpServletResponse response) {
        return sessions.authenticated(request, response, (owner, now) -> {
            var access = access(owner);
            if (access == null) return ResponseEntity.status(403).build();
            var body = JsonInput.read(request);
            if (body.size() != 1 || !(body.has("name") || body.has("personalName"))) return JsonInput.error(400);
            boolean common = body.has("name");
            if (common && !"ADMIN".equals(access.role())) return ResponseEntity.status(403).build();
            var input = body.get(common ? "name" : "personalName");
            String name = null;
            if (common || !input.isNull()) {
                if (!input.isString()) return JsonInput.error(400);
                var valid = Household.validName(input.asString());
                if (valid.isEmpty()) return JsonInput.error(400);
                name = valid.get();
            }
            if (common) db.update("UPDATE household SET name=? WHERE id=?", name, access.household());
            else db.update("UPDATE household_member SET personal_name=? WHERE user_id=?", name, owner);
            return ResponseEntity.ok(details(owner, access));
        });
    }

    @DeleteMapping("/membership/{id}")
    ResponseEntity<?> leave(@PathVariable String id, HttpServletRequest request, HttpServletResponse response) {
        return sessions.authenticated(request, response, (owner, now) -> {
            var access = access(owner);
            UUID expected = JsonInput.pathId(id);
            if (access == null || !access.membership().equals(expected)) return ResponseEntity.noContent().build();
            if ("ADMIN".equals(access.role())) return ResponseEntity.status(403).build();
            UUID admin = db.queryForObject("SELECT user_id FROM household_member WHERE household_id=? AND role='ADMIN'",
                    UUID.class, access.household());
            return depart(access.household(), owner, admin, false);
        });
    }

    @DeleteMapping("/members/{id}")
    ResponseEntity<?> remove(@PathVariable String id, HttpServletRequest request, HttpServletResponse response) {
        return sessions.authenticated(request, response, (owner, now) -> {
            var access = access(owner);
            if (access == null || !"ADMIN".equals(access.role())) return ResponseEntity.status(403).build();
            var members = db.queryForList("""
                    SELECT user_id,role FROM household_member WHERE household_id=? AND COALESCE(membership_id,user_id)=?
                    FOR UPDATE
                    """, access.household(), JsonInput.pathId(id));
            if (members.isEmpty()) return ResponseEntity.noContent().build();
            var member = members.getFirst();
            if ("ADMIN".equals(member.get("role"))) return ResponseEntity.status(403).build();
            return depart(access.household(), (UUID) member.get("user_id"), owner, true);
        });
    }

    private ResponseEntity<?> depart(UUID household, UUID member, UUID admin, boolean removed) {
        if (lists.countReservedShares(household, member) > 0)
            return ResponseEntity.status(409).body(Map.of("code","ACTIVE_PURCHASES"));
        lists.transferDepartingShares(household, member, admin, removed);
        if (!removed) {
            db.update("""
                    INSERT INTO account_notification(id, recipient_id, household_id, kind)
                    VALUES (?, ?, ?, 'REVIEW_OPEN_QUANTITIES')
                    """, UUID.randomUUID(), admin, household);
        }
        db.update("DELETE FROM household_member WHERE household_id=? AND user_id=?", household, member);
        // Auch nach dem Beitritt neu erstellte offene Links dürfen beim Wiedereintritt nicht gelten.
        db.update("""
                UPDATE household_invitation SET token_digest=NULL WHERE household_id=?
                AND recipient=(SELECT email FROM user_account WHERE id=?)
                """, household, member);
        return ResponseEntity.noContent().build();
    }
}
