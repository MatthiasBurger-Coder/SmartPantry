package de.smartpantry.http;

import com.networknt.schema.Schema;
import com.networknt.schema.SchemaRegistry;
import com.networknt.schema.SpecificationVersion;
import de.smartpantry.logging.ClientSink;
import jakarta.servlet.http.HttpServletRequest;
import java.time.Clock;
import java.time.Instant;
import java.util.*;
import org.springframework.beans.factory.annotation.Value;
import org.springframework.http.ResponseEntity;
import org.springframework.web.bind.annotation.PostMapping;
import org.springframework.web.bind.annotation.RestController;
import tools.jackson.databind.JsonNode;

@RestController
class Telemetry {
    private final Map<String, Deque<Long>> attempts = new HashMap<>();
    private final LinkedHashMap<UUID, Long> delivered = new LinkedHashMap<>();
    private final Schema schema;
    private final ClientSink sink;
    private final Clock clock;
    private final int capacity;
    @Value("${smartpantry.logging.attempts:30}") private int budget = 30;
    @Value("${smartpantry.logging.max-bytes:65536}") private int maxBytes = 65536;
    @Value("${smartpantry.logging.max-events:20}") private int maxEvents = 20;

    Telemetry(ClientSink sink, Clock clock, @Value("${smartpantry.logging.cache-size:10000}") int capacity) {
        this.sink = sink;
        this.clock = clock;
        this.capacity = Math.max(1, capacity);
        var api = JsonInput.JSON.readTree(getClass().getResourceAsStream("/openapi.json"));
        var definition = JsonInput.JSON.createObjectNode();
        definition.set("components", api.path("components"));
        definition.put("$ref", "#/components/schemas/Batch");
        schema = SchemaRegistry.withDefaultDialect(SpecificationVersion.DRAFT_2020_12).getSchema(definition);
    }

    @PostMapping("/api/telemetry/logs")
    ResponseEntity<?> receive(HttpServletRequest request) {
        long delay = limit(request.getRemoteAddr());
        if (delay > 0) return ResponseEntity.status(429).header("Retry-After", Long.toString(delay))
                .body(Map.of("code", "RATE_LIMITED"));
        try {
            var body = JsonInput.read(request, Math.clamp(maxBytes, 1, 65536));
            if (body.path("events").size() > maxEvents || !schema.validate(body).isEmpty()) return JsonInput.error(400);
            var events = body.path("events");
            for (var event : events) Instant.parse(event.path("timestamp").asString());
            emit(events);
            return ResponseEntity.noContent().build();
        } catch (JsonInput.Invalid e) { return JsonInput.error(e.status); }
        catch (java.time.format.DateTimeParseException e) { return JsonInput.error(400); }
        catch (RuntimeException e) { return JsonInput.error(503); }
    }

    private synchronized long limit(String address) {
        long now = clock.millis();
        if (attempts.size() >= 4096 && !attempts.containsKey(address)) {
            attempts.values().removeIf(q -> q.getLast() <= now - 60000);
            if (attempts.size() >= 4096) return 60;
        }
        var times = attempts.computeIfAbsent(address, ignored -> new ArrayDeque<>());
        while (!times.isEmpty() && times.getFirst() <= now - 60000) times.removeFirst();
        if (times.size() >= Math.max(1, budget)) return Math.ceilDiv(times.getFirst() + 60000 - now, 1000L);
        times.addLast(now);
        return 0;
    }

    private synchronized void emit(JsonNode events) {
        long now = clock.millis();
        while (!delivered.isEmpty() && delivered.firstEntry().getValue() <= now - 86400000)
            delivered.pollFirstEntry();
        Set<UUID> batch = new HashSet<>();
        for (var event : events) {
            var id = UUID.fromString(event.path("eventId").asString());
            if (!batch.add(id) || delivered.containsKey(id)) continue;
            sink.accept(event.toString());
            delivered.put(id, now);
            if (delivered.size() > capacity) delivered.pollFirstEntry();
        }
    }
}
