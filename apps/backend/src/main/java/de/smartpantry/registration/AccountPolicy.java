package de.smartpantry.registration;

import java.time.Instant;

/** Alle Fristen sind halboffen. Der Grenzzeitpunkt gehört bereits zum Folgezustand. */
public record AccountPolicy(int lifetime, int cooldown, int attempts, int idle, int absolute) {
    public AccountPolicy {
        if (lifetime < 1 || cooldown < 1 || attempts < 1 || idle < 1 || absolute < idle)
            throw new IllegalArgumentException("Ungültige Kontofristen");
    }

    public boolean replaceable(Instant issued, Instant now) {
        return issued == null || !now.isBefore(issued.plusSeconds(cooldown));
    }

    public boolean usable(Instant issued, int failures, Instant now) {
        return failures < attempts && now.isBefore(issued.plusSeconds(lifetime));
    }

    public boolean active(Instant created, Instant touched, Instant now) {
        return now.isBefore(created.plusSeconds(absolute)) && now.isBefore(touched.plusSeconds(idle));
    }
}
