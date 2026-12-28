package de.smartpantry.shopping;

import java.math.BigDecimal;
import java.util.LinkedHashMap;
import java.util.List;
import java.util.Map;
import java.util.Objects;
import java.util.Optional;
import java.util.UUID;

/** Open, personally assigned demands on one shared item, expressed in the same unit. */
public final class OpenPersonalShares {
    public record Share(UUID demandId, UUID ownerId, BigDecimal quantity, String unit) {
        public Share {
            Objects.requireNonNull(demandId);
            Objects.requireNonNull(ownerId);
            if (quantity.signum() <= 0) throw new IllegalArgumentException("Expected a positive quantity");
            quantity = quantity.stripTrailingZeros();
            unit = unit.strip();
            if (unit.isEmpty()) throw new IllegalArgumentException("Missing unit");
        }
    }

    private final String unit;
    private final Map<UUID, Share> shares = new LinkedHashMap<>();

    public OpenPersonalShares(Share first) {
        unit = first.unit();
        shares.put(first.demandId(), first);
    }

    /** The caller has selected this item and confirmed combining the quantities. */
    public void addConfirmed(Share share) {
        if (!unit.equals(share.unit())) throw new IllegalArgumentException("Different units");
        Share previous = shares.putIfAbsent(share.demandId(), share);
        if (previous != null && !previous.equals(share)) {
            throw new IllegalArgumentException("Demand already present with different data");
        }
    }

    public Optional<Share> withdrawOwn(UUID actorId, UUID demandId) {
        Share share = shares.get(demandId);
        if (share == null || !share.ownerId().equals(actorId)) return Optional.empty();
        return Optional.of(shares.remove(demandId));
    }

    public BigDecimal total() {
        return shares.values().stream().map(Share::quantity).reduce(BigDecimal.ZERO, BigDecimal::add);
    }

    public List<Share> shares() {
        return List.copyOf(shares.values());
    }
}
