package de.smartpantry.http;

import de.smartpantry.registration.AccountPolicy;

import de.smartpantry.registration.Registration;
import jakarta.servlet.http.*;
import java.sql.Timestamp;
import java.time.*;
import java.util.*;
import java.util.function.BiFunction;
import org.springframework.beans.factory.annotation.Value;
import org.springframework.http.*;
import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.security.crypto.argon2.Argon2PasswordEncoder;
import org.springframework.transaction.support.TransactionTemplate;
import org.springframework.web.bind.annotation.*;

@RestController
@RequestMapping("/api/v1")
class Sessions {
    private static final String COOKIE = "sp_session";
    private static final String REMAINING = "X-Session-Remaining-Ms";
    private final Argon2PasswordEncoder passwords = new Argon2PasswordEncoder(16, 32, 1, 19456, 2);
    private final String dummy = passwords.encode(UUID.randomUUID().toString());
    private final JdbcTemplate db;
    private final TransactionTemplate tx;
    private final Clock clock;
    private final AccountPolicy policy;
    private final AccessLimits limits;
    private final boolean local;
    private final Set<String> origins;
    private final Profiles profiles;

    Sessions(JdbcTemplate db, TransactionTemplate tx, Clock clock, AccountPolicy policy, AccessLimits limits, Profiles profiles,
             @Value("${smartpantry.local-test:false}") boolean local,
             @Value("${smartpantry.web-origins:}") Set<String> origins) {
        this.db = db;
        this.tx = tx;
        this.clock = clock;
        this.policy = policy;
        this.limits = limits;
        this.local = local;
        this.origins = origins;
        this.profiles = profiles;
    }

    @org.springframework.scheduling.annotation.Scheduled(fixedDelay = 3600000, initialDelay = 3600000)
    void cleanup() {
        Instant now = clock.instant();
        db.update("DELETE FROM account_session WHERE touched<=? OR created<=?",
                Timestamp.from(now.minusSeconds(policy.idle())), Timestamp.from(now.minusSeconds(policy.absolute())));
    }

    @RequestMapping(path = "/session", method = {RequestMethod.POST, RequestMethod.GET, RequestMethod.DELETE})
    ResponseEntity<?> handle(HttpServletRequest request, HttpServletResponse response) {
        return handle(request, response, null);
    }

    @RequestMapping(path = "/me/profile", method = {RequestMethod.GET, RequestMethod.PATCH})
    ResponseEntity<?> profile(HttpServletRequest request, HttpServletResponse response) {
        return authenticated(request, response, (owner, now) -> profiles.handle(owner, request, now));
    }

    ResponseEntity<?> authenticated(HttpServletRequest request, HttpServletResponse response,
                                    BiFunction<UUID, Instant, ResponseEntity<?>> action) {
        return handle(request, response, Objects.requireNonNull(action));
    }

    private ResponseEntity<?> handle(HttpServletRequest request, HttpServletResponse response,
                                     BiFunction<UUID, Instant, ResponseEntity<?>> action) {
        response.setHeader("Cache-Control", "no-store");
        String origin = request.getHeader("Origin");
        String client = request.getHeader("X-Client");
        String auth = request.getHeader("Authorization");
        boolean cookies = request.getHeader("Cookie") != null;
        boolean login = action == null && request.getMethod().equals("POST");
        boolean logout = action == null && request.getMethod().equals("DELETE");
        if (!local && !request.isSecure()) return ResponseEntity.status(403).build();
        if (origin != null && (!origins.contains(origin) || origin.isBlank() || origin.equals("null")))
            return ResponseEntity.status(403).build();
        if (cookies && auth != null) return JsonInput.error(400);
        for (String name : List.of("Origin", "X-Client", "Authorization"))
            if (Collections.list(request.getHeaders(name)).size() > 1) return JsonInput.error(400);
        boolean android = "android".equals(client) || auth != null;
        if (android && (origin != null || cookies || "web".equals(client))) return ResponseEntity.status(403).build();
        if (login && auth != null) return JsonInput.error(400);
        if (!android && !Set.of("GET", "HEAD").contains(request.getMethod()) && (origin == null || !"web".equals(client)))
            return ResponseEntity.status(403).build();
        try {
            if (login) {
                var body = JsonInput.read(request);
                if (body.size() != 2 || !body.path("email").isString() || !body.path("password").isString())
                    return JsonInput.error(400);
                String email = Registration.normalize(body.get("email").asString());
                return limits.run("login", email, request.getRemoteAddr(),
                        () -> login(email, body.get("password").asString(), android));
            }
            String token = null;
            if (android && auth != null && auth.startsWith("Bearer ")) token = auth.substring(7);
            if (!android && request.getCookies() != null)
                for (Cookie cookie : request.getCookies()) if (COOKIE.equals(cookie.getName())) {
                    if (token != null) return JsonInput.error(400);
                    token = cookie.getValue();
                }
            String key = AccessLimits.hash(token == null ? "" : token);
            boolean passive = request.getRequestURI().contains("/shopping-list/sync/changes/")
                    || request.getRequestURI().endsWith(DashboardOverview.PATH);
            return tx.execute(status -> use(key, android, logout, action, passive));
        } catch (Registration.InvalidInput invalid) { return denied(); }
        catch (JsonInput.Invalid e) { return JsonInput.error(e.status); }
        catch (RuntimeException failure) { return JsonInput.error(503); }
    }

    private ResponseEntity<?> denied() { return ResponseEntity.status(401).build(); }

    private String cookie(String value, int seconds, String path) {
        return ResponseCookie.from(COOKIE, value).httpOnly(true).secure(!local)
                .sameSite("Strict").path(path).maxAge(seconds).build().toString();
    }

    private boolean eligible(Map<String,Object> row) {
        return Boolean.TRUE.equals(row.get("email_verified")) && "ACTIVE".equals(row.get("status"));
    }

    private ResponseEntity<?> login(String email, String password, boolean android) {
        var rows = db.queryForList("""
                SELECT a.id,a.display_name,a.email_verified,u.status,u.password_hash
                FROM user_account a JOIN user_credentials u ON a.id=u.user_id WHERE a.email=? FOR UPDATE OF u
                """, email);
        var user = rows.isEmpty() ? null : rows.getFirst();
        boolean matches = passwords.matches(password, user == null ? dummy : (String) user.get("password_hash"));
        if (user == null) return denied();
        var id = user.get("id");
        if (!matches || !eligible(user)) {
            db.update("UPDATE user_credentials SET failed_login_attempts=failed_login_attempts+1 WHERE user_id=?", id);
            return denied();
        }
        String token = OpaqueTokens.issue();
        Timestamp now = Timestamp.from(clock.instant());
        db.update("UPDATE user_credentials SET failed_login_attempts=0 WHERE user_id=?", id);
        db.update("UPDATE user_account SET last_login_at=? WHERE id=?", now, id);
        db.update("INSERT INTO account_session(digest,user_id,transport,created,touched) VALUES(?,?,?,?,?)",
                AccessLimits.hash(token), id, android ? "android" : "web", now, now);
        var result = ResponseEntity.ok().header(REMAINING, Long.toString(policy.idle() * 1000L));
        var body = new HashMap<String,Object>();
        body.put("id", id);
        body.put("displayName", user.get("display_name"));
        if (android) body.put("token", token);
        else result.header("Set-Cookie", cookie(token, policy.absolute(), "/api/v1"), cookie("", 0, "/api/v1/session"));
        return result.body(body);
    }

    private ResponseEntity<?> use(String key, boolean android, boolean logout,
                                  BiFunction<UUID, Instant, ResponseEntity<?>> action, boolean heartbeat) {
        String transport = android ? "android" : "web";
        if (logout) {
            db.update("DELETE FROM account_session WHERE digest=? AND transport=?", key, transport);
            var result = ResponseEntity.noContent();
            if (!android) result.header("Set-Cookie", cookie("", 0, "/api/v1"), cookie("", 0, "/api/v1/session"));
            return result.build();
        }
        var rows = db.queryForList("""
                SELECT s.created,s.touched,a.id,a.display_name,a.email_verified,u.status FROM account_session s
                JOIN user_account a ON a.id=s.user_id JOIN user_credentials u ON u.user_id=a.id
                WHERE s.digest=? AND s.transport=? FOR UPDATE OF s
                """, key, transport);
        if (rows.isEmpty()) return denied();
        var row = rows.getFirst();
        Instant now = clock.instant();
        if (!eligible(row) || !policy.active(((Timestamp) row.get("created")).toInstant(),
                ((Timestamp) row.get("touched")).toInstant(), now)) {
            db.update("DELETE FROM account_session WHERE digest=?", key);
            return denied();
        }
        ResponseEntity<?> result = action == null
                ? ResponseEntity.ok(Map.of("id", row.get("id"), "displayName", row.get("display_name")))
                : action.apply((UUID) row.get("id"), now);
        if (result.getStatusCode().is2xxSuccessful()) {
            if (!heartbeat) db.update("UPDATE account_session SET touched=? WHERE digest=?", Timestamp.from(now), key);
            Instant end = ((Timestamp) row.get("created")).toInstant().plusSeconds(policy.absolute());
            Instant last = heartbeat ? ((Timestamp) row.get("touched")).toInstant() : now;
            long remaining = Math.min(Duration.between(now,last.plusSeconds(policy.idle())).toMillis(),
                    Duration.between(now, end).toMillis());
            return ResponseEntity.status(result.getStatusCode()).headers(result.getHeaders())
                    .header(REMAINING, Long.toString(remaining)).body(result.getBody());
        }
        return result;
    }
}
