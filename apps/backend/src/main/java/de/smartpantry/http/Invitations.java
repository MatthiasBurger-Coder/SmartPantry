package de.smartpantry.http;

import de.smartpantry.registration.Registration;
import jakarta.servlet.http.HttpServletRequest;
import jakarta.servlet.http.HttpServletResponse;
import java.sql.Timestamp;
import java.time.Clock;
import java.time.Duration;
import java.time.Instant;
import java.time.temporal.ChronoUnit;
import java.util.Map;
import java.util.Objects;
import java.util.UUID;
import java.util.function.BiFunction;
import org.springframework.http.ResponseEntity;
import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.jdbc.core.RowMapper;
import org.springframework.web.bind.annotation.*;

@RestController
@RequestMapping("/api/v1/me/household/invitations")
class Invitations {
    record Invitation(UUID id, String email, Instant createdAt, Instant expiresAt) {}
    private record Admin(UUID owner, UUID household) {}
    private static final Duration LIFETIME = Duration.ofHours(24);
    private static final RowMapper<Invitation> INVITATION = (row, index) -> new Invitation(
            row.getObject("id", UUID.class), row.getString("recipient"),
            row.getTimestamp("created_at").toInstant(), row.getTimestamp("expires_at").toInstant());

    private final Sessions sessions;
    private final JdbcTemplate db;
    private final Clock clock;

    Invitations(Sessions sessions, JdbcTemplate db, Clock clock) {
        this.sessions = sessions;
        this.db = db;
        this.clock = clock;
    }

    private ResponseEntity<?> asAdmin(HttpServletRequest request, HttpServletResponse response,
                                      BiFunction<Admin, Instant, ResponseEntity<?>> action) {
        return sessions.authenticated(request, response, (owner, now) -> {
            var households = db.queryForList("""
                    SELECT h.id FROM household_member m JOIN household h ON h.id=m.household_id
                    WHERE m.user_id=? AND m.role='ADMIN' FOR NO KEY UPDATE OF h FOR UPDATE OF m
                    """, UUID.class, owner);
            if (households.isEmpty()) return ResponseEntity.status(403).build();
            return action.apply(new Admin(owner, households.getFirst()), clock.instant().truncatedTo(ChronoUnit.MICROS));
        });
    }

    @GetMapping
    ResponseEntity<?> open(HttpServletRequest request, HttpServletResponse response) {
        return asAdmin(request, response, (admin, now) -> ResponseEntity.ok(db.query("""
                SELECT id,recipient,created_at,expires_at FROM household_invitation
                WHERE household_id=? AND token_digest IS NOT NULL AND expires_at>? ORDER BY created_at,id
                """, INVITATION, admin.household(), Timestamp.from(now))));
    }

    @PostMapping
    ResponseEntity<?> create(HttpServletRequest request, HttpServletResponse response) {
        return issue(null, request, response);
    }

    @PatchMapping("/{invitationId}")
    ResponseEntity<?> replace(@PathVariable String invitationId, HttpServletRequest request, HttpServletResponse response) {
        return issue(invitationId, request, response);
    }

    private ResponseEntity<?> issue(String previousId, HttpServletRequest request, HttpServletResponse response) {
        return asAdmin(request, response, (admin, now) -> {
            UUID household = admin.household();
            UUID replaces = previousId == null ? null : JsonInput.pathId(previousId);
            UUID key = JsonInput.idempotencyKey(request);
            var body = JsonInput.read(request);
            if (body.size() != 1 || !body.path("email").isString()) return JsonInput.error(400);
            String email;
            try { email = Registration.normalize(body.get("email").asString()); }
            catch (Registration.InvalidInput invalid) { return JsonInput.error(400); }
            var previous = db.query("""
                    SELECT id,recipient,created_at,expires_at,replaces_id,token_digest IS NOT NULL AS enabled
                    FROM household_invitation WHERE household_id=? AND creation_key=?
                    """, (row, index) -> {
                var invitation = INVITATION.mapRow(row, index);
                if (!invitation.email().equals(email) || !Objects.equals(replaces, row.getObject("replaces_id", UUID.class)))
                    return conflict("KEY_REUSED");
                if (!row.getBoolean("enabled") || !now.isBefore(invitation.expiresAt())) return conflict("INVITATION_CLOSED");
                return ResponseEntity.ok(invitation);
            }, household, key);
            if (!previous.isEmpty()) return previous.getFirst();

            if (replaces != null) {
                int closed = db.update("""
                        UPDATE household_invitation SET token_digest=NULL WHERE id=? AND household_id=?
                        AND token_digest IS NOT NULL AND expires_at>?
                        """, replaces, household, Timestamp.from(now));
                if (closed == 0) return ResponseEntity.notFound().build();
            }
            var invitation = new Invitation(UUID.randomUUID(), email, now, now.plus(LIFETIME));
            String token = OpaqueTokens.issue();
            db.update("""
                    INSERT INTO household_invitation(id,household_id,creation_key,recipient,token_digest,created_at,expires_at,replaces_id,inviter_id)
                    VALUES(?,?,?,?,?,?,?,?,?)
                    """, invitation.id(), household, key, email, AccessLimits.hash(token),
                    Timestamp.from(now), Timestamp.from(invitation.expiresAt()), replaces, admin.owner());
            return ResponseEntity.status(201).body(Map.of("invitation", invitation, "linkPath", "/invite#" + token));
        });
    }

    private static ResponseEntity<?> conflict(String code) {
        return ResponseEntity.status(409).body(Map.of("code", code));
    }

    @DeleteMapping("/{invitationId}")
    ResponseEntity<?> revoke(@PathVariable String invitationId, HttpServletRequest request, HttpServletResponse response) {
        return asAdmin(request, response, (admin, now) -> {
            UUID id = JsonInput.pathId(invitationId);
            int rows = db.update("""
                    UPDATE household_invitation SET token_digest=NULL WHERE id=? AND household_id=?
                    """, id, admin.household());
            return rows == 0 ? ResponseEntity.notFound().build() : ResponseEntity.noContent().build();
        });
    }
}
