package de.smartpantry.shopping;

import java.time.Duration;
import java.time.Instant;

final class ShoppingFieldOrder {
    private static final Duration CLOCK_TOLERANCE = Duration.ofMinutes(5);

    record Decision(boolean accepted, Instant effectiveTime) {}

    static Decision decide(long base, long current, long reservationVersion, Instant previous,
                           Instant anchor, Instant changed, Instant received) {
        boolean plausible = plausible(anchor,changed,received);
        boolean accepted = base <= current && (base == current || (base >= reservationVersion && plausible
                && !changed.isBefore(previous)));
        return new Decision(accepted,plausible ? changed : received);
    }

    static boolean plausible(Instant anchor, Instant changed, Instant received) {
        return anchor != null && changed != null && !anchor.isAfter(received)
                && !changed.isBefore(anchor.minus(CLOCK_TOLERANCE))
                && !changed.isAfter(received.plus(CLOCK_TOLERANCE));
    }
}
