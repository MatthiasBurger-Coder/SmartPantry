package de.smartpantry.replay;

import java.nio.charset.StandardCharsets;
import java.security.MessageDigest;
import java.util.UUID;
import java.util.function.Supplier;

/** Port zur serialisierten Ausführung innerhalb derselben Transaktion wie die Fachaktion. */
public final class Idempotency {
    public static final class Busy extends RuntimeException {}
    public static final class Changed extends RuntimeException {}
    public record Result(String fingerprint, UUID id) {}
    public interface Reservation {
        Result previous();
        void save(Result result);
    }
    public interface Store {
        UUID locked(String scope, UUID key, java.util.function.Function<Reservation,UUID> work);
    }

    private final Store store;
    public Idempotency(Store store) { this.store = store; }

    public UUID execute(String scope, UUID key, java.util.List<String> fingerprints, Supplier<UUID> action) {
        return store.locked(scope, key, reservation -> {
            var previous = reservation.previous();
            if (previous != null) {
                var expected = previous.fingerprint().getBytes(StandardCharsets.US_ASCII);
                for (String value : fingerprints) {
                    if (MessageDigest.isEqual(expected, value.getBytes(StandardCharsets.US_ASCII))) return previous.id();
                }
                throw new Changed();
            }
            UUID id = action.get();
            reservation.save(new Result(fingerprints.getFirst(), id));
            return id;
        });
    }
}
