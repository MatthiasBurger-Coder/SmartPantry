package de.smartpantry.http;

import java.nio.charset.StandardCharsets;
import java.security.GeneralSecurityException;
import de.smartpantry.replay.Idempotency;
import java.sql.Timestamp;
import java.time.Clock;
import java.time.Duration;
import java.util.*;
import java.util.function.Supplier;
import javax.crypto.Mac;
import javax.crypto.spec.SecretKeySpec;
import org.springframework.beans.factory.annotation.Value;
import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.scheduling.annotation.EnableScheduling;
import org.springframework.scheduling.annotation.Scheduled;
import org.springframework.stereotype.Component;
import org.springframework.transaction.support.TransactionTemplate;
import tools.jackson.databind.JsonNode;

@Component
@EnableScheduling
public class ReplayStore implements Idempotency.Store {
    private final JdbcTemplate db;
    private final TransactionTemplate tx;
    private final Clock clock;
    private final List<String> secrets;

    public ReplayStore(JdbcTemplate db, TransactionTemplate tx, Clock clock,
                       @Value("${smartpantry.replay-secrets:}") String keys) {
        this.db = db;
        this.tx = tx;
        this.clock = clock;
        secrets = Arrays.stream(keys.split(",")).map(String::strip).toList();
    }

    // Ein Transaktions-Lock koordiniert auch mehrere JVMs. Die Suche prüft immer den ganzen Schlüssel.
    public UUID execute(String scope, UUID key, JsonNode body, Supplier<UUID> action) {
        if (secrets.stream().anyMatch(secret -> secret.length() < 32)) throw new IllegalStateException();
        var fingerprints = secrets.stream().map(secret -> fingerprint(secret, scope, key, body)).toList();
        return new Idempotency(this).execute(scope, key, fingerprints, action);
    }

    @Override public UUID locked(String scope, UUID key,
                                  java.util.function.Function<Idempotency.Reservation,UUID> work) {
        return tx.execute(status -> {
            boolean acquired = Boolean.TRUE.equals(db.queryForObject(
                    "SELECT pg_try_advisory_xact_lock(hashtextextended(?, 0))", Boolean.class, scope + "/" + key));
            if (!acquired) throw new Idempotency.Busy();
            var existing = db.queryForList("""
                    SELECT fingerprint, result_id FROM registration_replay
                    WHERE scope=? AND request_key=? AND expires_at>?
                    """, scope, key, Timestamp.from(clock.instant()));
            return work.apply(new Idempotency.Reservation() {
                public Idempotency.Result previous() {
                    if (existing.isEmpty()) return null;
                    var stored = existing.getFirst();
                    return new Idempotency.Result((String) stored.get("fingerprint"), (UUID) stored.get("result_id"));
                }

                public void save(Idempotency.Result result) {
                    int written = db.update("""
                            INSERT INTO registration_replay(scope,request_key,fingerprint,result_id,expires_at)
                            VALUES (?,?,?,?,?) ON CONFLICT (scope,request_key) DO UPDATE SET
                            fingerprint=excluded.fingerprint,result_id=excluded.result_id,expires_at=excluded.expires_at
                            """, scope, key, result.fingerprint(), result.id(),
                            Timestamp.from(clock.instant().plus(Duration.ofDays(1))));
                    if (written != 1) throw new IllegalStateException();
                }
            });
        });
    }

    @Scheduled(fixedDelay = 3600000, initialDelay = 3600000)
    public void cleanup() {
        db.update("DELETE FROM registration_replay WHERE expires_at<=?", Timestamp.from(clock.instant()));
    }

    static String fingerprint(String secret, String scope, UUID key, JsonNode body) {
        try {
            Mac mac = Mac.getInstance("HmacSHA256");
            mac.init(new SecretKeySpec(secret.getBytes(StandardCharsets.UTF_8), "HmacSHA256"));
            StringBuilder buffer = new StringBuilder("v1/").append(scope).append('/').append(key).append('/');
            encode(body, buffer);
            return "v1:" + HexFormat.of().formatHex(mac.doFinal(buffer.toString().getBytes(StandardCharsets.UTF_8)));
        } catch (GeneralSecurityException ex) { throw new IllegalStateException(); }
    }

    // JSON-Strings bleiben gequotet, Zahlen werden ohne Expansion großer Exponenten verglichen.
    private static void encode(JsonNode node, StringBuilder out) {
        if (node.isObject()) {
            out.append('{');
            for (String name : new TreeSet<>(node.propertyNames())) {
                out.append(JsonInput.JSON.writeValueAsString(name)).append(':');
                encode(node.get(name), out);
                out.append(',');
            }
            out.append('}');
        } else if (node.isArray()) {
            out.append('[');
            for (var item : node) {
                encode(item, out);
                out.append(',');
            }
            out.append(']');
        } else if (node.isNumber()) out.append(node.decimalValue().stripTrailingZeros());
        else out.append(node);
    }
}
