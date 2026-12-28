package de.smartpantry.http;

import java.io.IOException;
import java.nio.ByteBuffer;
import java.nio.charset.StandardCharsets;
import java.util.Collections;
import java.util.Map;
import java.util.UUID;
import jakarta.servlet.http.HttpServletRequest;
import org.springframework.http.MediaType;
import org.springframework.http.ResponseEntity;
import tools.jackson.core.JacksonException;
import tools.jackson.core.StreamReadFeature;
import tools.jackson.databind.DeserializationFeature;
import tools.jackson.databind.JsonNode;
import tools.jackson.databind.MapperFeature;
import tools.jackson.databind.json.JsonMapper;

final class JsonInput {
    static final JsonMapper JSON = JsonMapper.builder()
            .enable(StreamReadFeature.STRICT_DUPLICATE_DETECTION)
            .enable(DeserializationFeature.FAIL_ON_TRAILING_TOKENS, DeserializationFeature.USE_BIG_DECIMAL_FOR_FLOATS,
                    DeserializationFeature.FAIL_ON_UNKNOWN_PROPERTIES)
            .disable(MapperFeature.ALLOW_COERCION_OF_SCALARS).build();

    static final class Invalid extends RuntimeException {
        final int status;
        Invalid(int status) { this.status = status; }
    }

    static ResponseEntity<?> error(int status) {
        return ResponseEntity.status(status).body(Map.of("code", switch (status) {
            case 415 -> "UNSUPPORTED";
            case 413 -> "TOO_LARGE";
            case 503 -> "UNAVAILABLE";
            default -> "INVALID";
        }));
    }

    // Auch Unicode-Escapes dürfen keine isolierten Surrogate einschleusen.
    private static boolean wellFormed(JsonNode node) {
        if (node.isString()) return StandardCharsets.UTF_8.newEncoder().canEncode(node.asString());
        if (node.isObject()) for (String name : node.propertyNames())
            if (!StandardCharsets.UTF_8.newEncoder().canEncode(name)) return false;
        for (var child : node) if (!wellFormed(child)) return false;
        return true;
    }

    static JsonNode read(HttpServletRequest request) { return read(request, 65536); }

    static UUID idempotencyKey(HttpServletRequest request) {
        var keys = Collections.list(request.getHeaders("Idempotency-Key"));
        if (keys.size() != 1 || !keys.getFirst().matches("(?i)[a-f0-9]{8}-[a-f0-9]{4}-4[a-f0-9]{3}-[89ab][a-f0-9]{3}-[a-f0-9]{12}"))
            throw new Invalid(400);
        return UUID.fromString(keys.getFirst());
    }

    static UUID pathId(String value) {
        try {
            UUID id = UUID.fromString(value);
            if (id.version() == 4 && id.variant() == 2 && id.toString().equalsIgnoreCase(value)) return id;
        } catch (IllegalArgumentException ignored) {}
        throw new Invalid(400);
    }

    static JsonNode read(HttpServletRequest request, int limit) {
        try {
            var type = MediaType.parseMediaType(request.getContentType());
            if (!"application".equalsIgnoreCase(type.getType()) || !"json".equalsIgnoreCase(type.getSubtype())
                    || (type.getCharset() != null && !StandardCharsets.UTF_8.equals(type.getCharset()))
                    || Collections.list(request.getHeaders("Content-Encoding")).stream()
                        .anyMatch(value -> !"identity".equalsIgnoreCase(value))) throw new Invalid(415);
        } catch (IllegalArgumentException ex) { throw new Invalid(415); }
        try {
            byte[] raw = request.getInputStream().readNBytes(limit + 1);
            if (raw.length > limit) throw new Invalid(413);
            var body = JSON.readTree(StandardCharsets.UTF_8.newDecoder().decode(ByteBuffer.wrap(raw)).toString());
            if (!body.isObject() || !wellFormed(body)) throw new Invalid(400);
            return body;
        } catch (IOException | JacksonException ex) { throw new Invalid(400); }
    }
}
