package de.smartpantry.telemetry.application;

import java.time.Instant;
import java.util.UUID;

public interface AppLogger {
    enum Source { admin, mobile, backend }
    enum Code { HTTP_FAILURE, RENDER_FAILURE, WINDOW_ERROR, UNHANDLED_REJECTION, REQUEST_FAILED, SLOW_REQUEST }
    record Event(UUID eventId, Instant timestamp, Source source, Code eventCode, UUID correlationId) {}

    void write(Event event);

    default void safely(Event event) {
        try {
            write(event);
        } catch (RuntimeException ignored) {
            // Der Ausfall eines Exporters darf keine weitere Meldung auslösen.
        }
    }
}
