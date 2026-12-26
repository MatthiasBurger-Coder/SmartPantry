package de.smartpantry.telemetry.application;

import java.util.LinkedHashSet;
import java.util.List;
import java.util.UUID;

public final class ReceiveLogs {
    private final AppLogger logger;
    private final LinkedHashSet<UUID> recent = new LinkedHashSet<>();

    public ReceiveLogs(AppLogger logger) {
        this.logger = logger;
    }

    private synchronized boolean first(UUID id) {
        if (!recent.add(id)) return false;
        if (recent.size() > 4096) recent.removeFirst();
        return true;
    }

    public void accept(List<AppLogger.Event> events) {
        for (var event : events) {
            if (first(event.eventId())) logger.safely(event);
        }
    }
}
