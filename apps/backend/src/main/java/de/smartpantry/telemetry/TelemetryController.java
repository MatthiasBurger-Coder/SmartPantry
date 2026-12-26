package de.smartpantry.telemetry;

import de.smartpantry.telemetry.application.AppLogger.*;
import de.smartpantry.telemetry.application.ReceiveLogs;
import jakarta.servlet.http.HttpServletRequest;
import org.springframework.http.ResponseEntity;
import org.springframework.web.bind.annotation.PostMapping;
import org.springframework.web.bind.annotation.RestController;
import tools.jackson.databind.JsonNode;
import tools.jackson.databind.json.JsonMapper;
import tools.jackson.databind.DeserializationFeature;

import java.io.IOException;
import java.time.Instant;
import java.util.*;

@RestController
class TelemetryController {
    static final String PATH = "/api/telemetry/logs";
    private static final int LIMIT = 16384;
    private static final Set<String> FIELDS = Set.of("schemaVersion", "source", "level", "eventCode",
            "eventId", "timestamp", "correlationId");
    private static final JsonMapper JSON = JsonMapper.builder()
            .enable(DeserializationFeature.FAIL_ON_READING_DUP_TREE_KEY, DeserializationFeature.FAIL_ON_TRAILING_TOKENS)
            .build();
    private final ReceiveLogs receiver;
    private final ArrayDeque<Long> arrivals = new ArrayDeque<>();

    TelemetryController(ReceiveLogs receiver) {
        this.receiver = receiver;
    }

    private synchronized boolean allow(long now) {
        while (!arrivals.isEmpty() && now - arrivals.getFirst() >= 60_000) arrivals.removeFirst();
        if (arrivals.size() >= 60) return false;
        arrivals.addLast(now);
        return true;
    }

    @PostMapping(path = PATH, consumes = "application/json")
    ResponseEntity<Void> receive(HttpServletRequest request) throws IOException {
        if (!"same-origin".equals(request.getHeader("Sec-Fetch-Site"))) return ResponseEntity.status(403).build();
        if (!allow(System.currentTimeMillis())) return ResponseEntity.status(429).build();
        if (request.getContentLengthLong() > LIMIT) return ResponseEntity.status(413).build();
        var bytes = request.getInputStream().readNBytes(LIMIT + 1);
        if (bytes.length > LIMIT) return ResponseEntity.status(413).build();
        var events = new ArrayList<Event>();
        try {
            var batch = JSON.readTree(bytes);
            if (!batch.isArray() || batch.isEmpty() || batch.size() > 20) return ResponseEntity.badRequest().build();
            for (var item : batch) events.add(parse(item));
        } catch (RuntimeException invalid) {
            return ResponseEntity.badRequest().build();
        }
        receiver.accept(events);
        return ResponseEntity.noContent().build();
    }

    static UUID uuid(String value) {
        var id = UUID.fromString(value);
        if (!id.toString().equals(value) || id.version() != 4 || id.variant() != 2) throw new IllegalArgumentException();
        return id;
    }

    private static Event parse(JsonNode item) {
        if (!item.isObject() || !FIELDS.containsAll(item.propertyNames())
                || !item.path("schemaVersion").isIntegralNumber() || !"1".equals(item.path("schemaVersion").toString())
                || !"ERROR".equals(item.path("level").asString())) throw new IllegalArgumentException();
        var source = Source.valueOf(item.path("source").asString());
        var code = Code.valueOf(item.path("eventCode").asString());
        if (source == Source.backend || code == Code.REQUEST_FAILED || code == Code.SLOW_REQUEST)
            throw new IllegalArgumentException();
        var timestamp = item.path("timestamp").asString();
        if (!timestamp.matches("[0-9]{4}-[0-9]{2}-[0-9]{2}T[0-9]{2}:[0-9]{2}:[0-5][0-9]\\.[0-9]{3}Z"))
            throw new IllegalArgumentException();
        return new Event(uuid(item.path("eventId").asString()), Instant.parse(timestamp), source, code,
                item.has("correlationId") ? uuid(item.get("correlationId").asString()) : null);
    }
}
