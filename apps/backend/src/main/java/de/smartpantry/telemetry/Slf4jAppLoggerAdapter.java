package de.smartpantry.telemetry;

import de.smartpantry.telemetry.application.AppLogger;
import org.slf4j.LoggerFactory;
import org.springframework.stereotype.Component;

@Component
final class Slf4jAppLoggerAdapter implements AppLogger {
    private static final org.slf4j.Logger LOG = LoggerFactory.getLogger("smartpantry.telemetry");

    public void write(Event event) {
        var entry = (event.eventCode() == Code.SLOW_REQUEST ? LOG.atWarn() : LOG.atError())
                .addKeyValue("schemaVersion", 1)
                .addKeyValue("source", event.source().name())
                .addKeyValue("eventId", event.eventId().toString())
                .addKeyValue("eventTime", event.timestamp().toString())
                .addKeyValue("eventCode", event.eventCode().name());
        if (event.correlationId() != null) entry.addKeyValue("correlationId", event.correlationId().toString());
        entry.log("SmartPantry");
    }
}
