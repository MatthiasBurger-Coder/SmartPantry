package de.smartpantry.shopping;

import java.math.BigDecimal;
import java.util.Map;
import java.util.TreeMap;
import java.util.UUID;

/** Erwartete offene Anteile beim Haken, eigene Korbanteile bei der Korrektur. */
public record CardAction(UUID membershipId, UUID eventId, UUID positionId, Map<UUID,BigDecimal> expected,
                         UUID tripId, Map<UUID,BigDecimal> corrected) {
    public String payload() {
        return positionId + ":" + new TreeMap<>(expected) + ":" + tripId + ":" + new TreeMap<>(corrected);
    }

    public Map<UUID,BigDecimal> targets(Map<UUID,BigDecimal> open, Map<UUID,BigDecimal> mine) {
        var current = tripId == null ? open : mine;
        if (current.isEmpty() || !current.keySet().equals(expected.keySet())) return Map.of();
        var result = new TreeMap<UUID,BigDecimal>();
        for (var entry : current.entrySet()) {
            UUID item = entry.getKey();
            BigDecimal amount = entry.getValue();
            if (amount.compareTo(expected.get(item)) != 0) return Map.of();
            if (tripId == null) result.put(item,amount.add(mine.getOrDefault(item,BigDecimal.ZERO)));
            else {
                var value = corrected.get(item);
                if (value == null || value.signum() < 0 || value.compareTo(amount) > 0) return Map.of();
                result.put(item,value);
            }
        }
        return tripId != null && corrected.size() != result.size() ? Map.of() : result;
    }
}
