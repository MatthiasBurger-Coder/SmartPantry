package de.smartpantry.logging;

import java.time.Clock;
import java.util.UUID;

import org.slf4j.LoggerFactory;
import org.springframework.beans.factory.annotation.Value;
import org.springframework.stereotype.Component;
import tools.jackson.databind.json.JsonMapper;

@Component
final class Slf4jAppLoggerAdapter implements AppLogger, ClientSink, AutoCloseable {
    private final Clock clock;
    private final JsonMapper json;
    private final OtlpExporter exporter;
    private final LocalArchive archive;

    Slf4jAppLoggerAdapter(Clock clock, JsonMapper json,
            @Value("${smartpantry.logging.otlp-url:}") String endpoint,
            @Value("${smartpantry.logging.directory:}") String directory) throws java.io.IOException {
        this.clock = clock;
        this.json = json;
        archive = directory.isBlank() ? null : new LocalArchive(java.nio.file.Path.of(directory), clock);
        exporter = endpoint.isBlank() ? null : new OtlpExporter(endpoint);
    }

    @Override public void error(Failure failure, UUID correlationId) {
        var record = json.createObjectNode()
                .put("eventId", UUID.randomUUID().toString())
                .put("timestamp", clock.instant().toString())
                .put("source", "BACKEND")
                .put("level", "ERROR")
                .put("eventCode", failure.name());
        if (correlationId != null) record.put("correlationId", correlationId.toString());
        publish(record.toString());
    }

    @Override public void accept(String validatedEvent) {
        var record = (tools.jackson.databind.node.ObjectNode) json.readTree(validatedEvent);
        publish(record.put("trusted", false).toString());
    }

    private void publish(String line) {
        LoggerFactory.getLogger("smartpantry.events").error(line);
        if (archive != null) archive.append(line);
        if (exporter != null) exporter.submit(line);
    }

    @Override public void close() {
        if (exporter != null) exporter.close();
        if (archive != null) archive.close();
    }
}
