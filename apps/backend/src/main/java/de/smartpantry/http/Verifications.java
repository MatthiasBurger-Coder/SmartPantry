package de.smartpantry.http;

import de.smartpantry.registration.AccountPolicy;

import de.smartpantry.registration.Registration;
import jakarta.servlet.http.HttpServletRequest;
import java.security.MessageDigest;
import java.sql.Timestamp;
import java.time.Clock;
import java.util.*;
import org.springframework.http.ResponseEntity;
import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.web.bind.annotation.*;

@RestController
@RequestMapping("/api/v1/email-verifications")
class Verifications {
    private final JdbcTemplate db;
    private final Clock clock;
    private final AccountPolicy policy;
    private final ChallengeStore codes;
    private final AccessLimits limits;

    Verifications(JdbcTemplate db, Clock clock, AccountPolicy policy, ChallengeStore codes, AccessLimits limits) {
        this.db = db;
        this.clock = clock;
        this.policy = policy;
        this.codes = codes;
        this.limits = limits;
    }

    @PostMapping ResponseEntity<?> verify(HttpServletRequest request) { return process(request, false); }
    @PostMapping("/resend") ResponseEntity<?> resend(HttpServletRequest request) { return process(request, true); }

    private ResponseEntity<?> process(HttpServletRequest request, boolean resend) {
        try {
            var body = JsonInput.read(request);
            if (!body.path("email").isString() || body.size() != (resend ? 1 : 2)) return JsonInput.error(400);
            String email = Registration.normalize(body.get("email").asString());
            if (!resend && (!body.path("code").isString() || !body.get("code").asString().matches("[0-9]{8}")))
                return JsonInput.error(400);
            return limits.run(resend ? "resend" : "verify", email, request.getRemoteAddr(),
                    () -> apply(email, resend ? null : body.get("code").asString()));
        } catch (JsonInput.Invalid e) { return JsonInput.error(e.status); }
        catch (Registration.InvalidInput e) { return JsonInput.error(400); }
        catch (RuntimeException e) { return JsonInput.error(503); }
    }

    private ResponseEntity<?> apply(String email, String code) {
        var pending = db.queryForList("""
                SELECT a.id FROM user_account a JOIN user_credentials u ON u.user_id=a.id
                WHERE email=? AND NOT email_verified AND u.status='PENDING_VERIFICATION'
                FOR UPDATE OF u
                """, email);
        if (!pending.isEmpty()) {
            UUID user = (UUID) pending.getFirst().get("id");
            var rows = db.queryForList("SELECT * FROM email_challenge WHERE user_id=? FOR UPDATE", user);
            var row = rows.isEmpty() ? null : rows.getFirst();
            var issued = row == null ? null : ((Timestamp) row.get("issued")).toInstant();
            var now = clock.instant();
            if (code == null) {
                if (policy.replaceable(issued, now)) codes.issue(user);
            } else if (issued != null && policy.usable(issued, (int) row.get("failures"), now)) {
                byte[] candidate = codes.digest(user, (UUID) row.get("version"), code);
                if (MessageDigest.isEqual((byte[]) row.get("digest"), candidate)) {
                    db.update("DELETE FROM email_challenge WHERE user_id=?", user);
                    db.update("UPDATE user_credentials SET status='ACTIVE' WHERE user_id=?", user);
                    db.update("UPDATE user_account SET email_verified=true,updated_at=? WHERE id=?", Timestamp.from(now), user);
                    return ResponseEntity.noContent().build();
                }
                db.update("UPDATE email_challenge SET failures=failures+1 WHERE user_id=?", user);
            }
        }
        return code == null ? ResponseEntity.accepted().build()
                : ResponseEntity.unprocessableContent().body(Map.of("code", "INVALID_CODE"));
    }
}
