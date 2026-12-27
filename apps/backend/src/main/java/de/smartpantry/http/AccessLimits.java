package de.smartpantry.http;

import java.security.*;
import java.sql.Timestamp;
import java.time.*;
import java.util.HexFormat;
import java.util.function.Supplier;
import org.springframework.core.env.Environment;
import org.springframework.http.ResponseEntity;
import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.stereotype.Component;
import org.springframework.transaction.support.TransactionTemplate;

@Component
class AccessLimits {
    private final JdbcTemplate db;
    private final TransactionTemplate tx;
    private final Clock clock;
    private final Environment config;

    AccessLimits(JdbcTemplate db, TransactionTemplate tx, Clock clock, Environment config) {
        this.db = db;
        this.tx = tx;
        this.clock = clock;
        this.config = config;
    }

    static String hash(String input) {
        try {
            return HexFormat.of().formatHex(MessageDigest.getInstance("SHA-256")
                    .digest(input.getBytes(java.nio.charset.StandardCharsets.UTF_8)));
        } catch (NoSuchAlgorithmException e) { throw new IllegalStateException(); }
    }

    private record Counter(String key, int hits, long remaining) {}

    @org.springframework.scheduling.annotation.Scheduled(fixedDelay = 3600000, initialDelay = 3600000)
    void cleanup() {
        int longest = java.util.stream.Stream.of("login", "verify", "resend")
                .mapToInt(action -> config.getProperty("smartpantry.limit." + action + ".seconds", Integer.class, 60))
                .max().orElseThrow();
        db.update("DELETE FROM access_limit WHERE started<=?", Timestamp.from(clock.instant().minusSeconds(longest)));
    }

    private Counter lock(String key, Instant now, int seconds) {
        db.update("""
                INSERT INTO access_limit(bucket,started,hits) VALUES (?,?,0)
                ON CONFLICT(bucket) DO NOTHING
                """, key, Timestamp.from(now));
        var row = db.queryForMap("SELECT * FROM access_limit WHERE bucket=? FOR UPDATE", key);
        Instant end = ((Timestamp) row.get("started")).toInstant().plusSeconds(seconds);
        if (!now.isBefore(end)) {
            db.update("UPDATE access_limit SET hits=0,started=? WHERE bucket=?", Timestamp.from(now), key);
            return new Counter(key, 0, seconds);
        }
        return new Counter(key, (int) row.get("hits"), Duration.between(now, end).minusNanos(1).toSeconds() + 1);
    }

    ResponseEntity<?> run(String action, String email, String source, Supplier<ResponseEntity<?>> work) {
        String prefix = "smartpantry.limit." + action + ".";
        int window = config.getProperty(prefix + "seconds", Integer.class, 60);
        int byEmail = config.getProperty(prefix + "email", Integer.class, 5);
        int bySource = config.getProperty(prefix + "source", Integer.class, 20);
        return tx.execute(status -> {
            Instant now = clock.instant();
            Counter ip = lock(hash(action + "/ip/" + source), now, window);
            if (ip.hits >= bySource) return blocked(ip);
            Counter address = lock(hash(action + "/email/" + email), now, window);
            if (address.hits >= byEmail) return blocked(address);
            var result = work.get();
            if (!action.equals("login") || result.getStatusCode().value() == 401)
                db.update("UPDATE access_limit SET hits=hits+1 WHERE bucket IN (?,?)", ip.key, address.key);
            return result;
        });
    }

    private ResponseEntity<?> blocked(Counter counter) {
        return ResponseEntity.status(429).header("Retry-After", Long.toString(counter.remaining)).build();
    }
}
