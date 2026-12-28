package de.smartpantry.http;

import de.smartpantry.household.JdbcHouseholds;
import jakarta.servlet.http.HttpServletRequest;
import jakarta.servlet.http.HttpServletResponse;
import java.sql.Timestamp;
import java.time.Clock;
import java.util.Map;
import java.util.UUID;
import org.springframework.http.ResponseEntity;
import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.web.bind.annotation.*;

@RestController
@RequestMapping("/api/v1/invitations")
class InvitationAcceptance {
    private final Sessions sessions;
    private final JdbcTemplate db;
    private final JdbcHouseholds households;
    private final Clock clock;

    InvitationAcceptance(Sessions sessions, JdbcTemplate db, JdbcHouseholds households, Clock clock) {
        this.sessions = sessions;
        this.db = db;
        this.households = households;
        this.clock = clock;
    }

    @PostMapping("/preview")
    ResponseEntity<?> preview(HttpServletRequest request, HttpServletResponse response) {
        return resolve(request, response, false);
    }

    @PostMapping("/accept")
    ResponseEntity<?> accept(HttpServletRequest request, HttpServletResponse response) {
        return resolve(request, response, true);
    }

    private ResponseEntity<?> resolve(HttpServletRequest request, HttpServletResponse response, boolean accept) {
        return sessions.authenticated(request, response, (owner, now) -> {
            var body = JsonInput.read(request);
            if (body.size() != 1 || !body.path("token").isString()) return JsonInput.error(400);
            String token = body.get("token").asString();
            if (!token.matches("[A-Za-z0-9_-]{43}")) return ResponseEntity.status(410).build();
            String digest = AccessLimits.hash(token);
            // Gleiche Reihenfolge wie bei der Gründung. Verschiedene Geräte sperren dieselbe Kontozeile.
            var emails = db.queryForList("SELECT email FROM user_account WHERE id=? AND email_verified=TRUE FOR NO KEY UPDATE",
                    String.class, owner);
            if (emails.isEmpty()) return ResponseEntity.status(403).build();
            var replay = db.queryForList("SELECT household_id FROM household_member WHERE user_id=? AND accepted_digest=? FOR SHARE",
                    UUID.class, owner, digest);
            if (accept && !replay.isEmpty()) return ResponseEntity.ok(households.current(owner).orElseThrow());
            var targets = db.queryForList("""
                    SELECT h.id FROM household h JOIN household_invitation i ON i.household_id=h.id
                    WHERE i.token_digest=? FOR NO KEY UPDATE OF h
                    """, UUID.class, digest);
            if (targets.isEmpty()) return ResponseEntity.status(410).build();
            // Nach der Haushaltssperre erneut prüfen: Widerruf, Ersatz, Ablauf und Annahme sind bindend.
            UUID target = targets.getFirst();
            var invites = db.queryForList("""
                    SELECT i.recipient,h.name,a.display_name FROM household_invitation i JOIN household h ON h.id=i.household_id
                    JOIN user_account a ON a.id=COALESCE(i.inviter_id,h.created_by)
                    WHERE i.household_id=? AND i.token_digest=? AND i.expires_at>?
                    """, target, digest, Timestamp.from(clock.instant()));
            if (invites.isEmpty()) return ResponseEntity.status(410).build();
            var invitation = invites.getFirst();
            if (!emails.getFirst().equals(invitation.get("recipient"))) return ResponseEntity.status(403).build();
            if (!accept) return ResponseEntity.ok(Map.of("householdName", invitation.get("name"),
                    "inviterDisplayName", invitation.get("display_name")));
            if (households.current(owner).isPresent())
                return ResponseEntity.status(409).body(Map.of("code","ALREADY_IN_HOUSEHOLD"));
            db.update("""
                    INSERT INTO household_member(user_id,household_id,role,membership_id,accepted_digest)
                    VALUES(?,?,'MEMBER',?,?)
                    """, owner, target, UUID.randomUUID(), digest);
            db.update("UPDATE household_invitation SET token_digest=NULL WHERE household_id=? AND recipient=?",
                    target, emails.getFirst());
            return ResponseEntity.ok(households.current(owner).orElseThrow());
        });
    }
}
