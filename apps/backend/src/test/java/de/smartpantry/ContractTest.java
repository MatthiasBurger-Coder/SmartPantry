package de.smartpantry;

import com.networknt.schema.SchemaRegistry;
import com.networknt.schema.SpecificationVersion;
import org.junit.jupiter.api.Test;
import tools.jackson.core.JacksonException;
import tools.jackson.core.StreamReadFeature;
import tools.jackson.databind.JsonNode;
import tools.jackson.databind.json.JsonMapper;
import tools.jackson.databind.node.ObjectNode;

import java.nio.charset.StandardCharsets;

import static org.junit.jupiter.api.Assertions.*;

class ContractTest {
    private static final JsonMapper JSON = JsonMapper.builder()
            .enable(StreamReadFeature.STRICT_DUPLICATE_DETECTION).build();
    private final SchemaRegistry schemas = SchemaRegistry.withDefaultDialect(SpecificationVersion.DRAFT_2020_12);
    private final JsonNode api = JSON.readTree(getClass().getResourceAsStream("/openapi.json"));
    private final JsonNode logs = api.path("paths").path("/api/telemetry/logs").path("post");

    @Test
    void bothClientsUseTheSameBatchSchema() {
        var definition = JSON.createObjectNode();
        definition.set("components", api.path("components"));
        definition.put("$ref", "#/components/schemas/Batch");
        var schema = schemas.getSchema(definition);
        var cases = JSON.readTree(getClass().getResourceAsStream("/cases.json"));
        var examples = logs.path("requestBody").path("content").path("application/json").path("examples");
        assertEquals(2, examples.size());
        assertFalse(cases.isEmpty());
        for (var example : examples) {
            for (var fixture : cases) {
                ObjectNode batch = (ObjectNode) example.path("value").deepCopy();
                ObjectNode event = (ObjectNode) batch.path("events").get(0);
                if (fixture.has("event")) event.setAll((ObjectNode) fixture.get("event"));
                if (fixture.has("root")) batch.setAll((ObjectNode) fixture.get("root"));
                var events = batch.putArray("events");
                for (int i = 0; i < fixture.path("count").asInt(1); i++) events.add(event);
                String raw = batch + " ".repeat(fixture.path("padding").asInt(0));
                if (fixture.has("duplicate")) raw = "{\"schemaVersion\":1," + raw.substring(1);
                boolean valid;
                try {
                    valid = raw.getBytes(StandardCharsets.UTF_8).length <= 65536
                            && schema.validate(JSON.readTree(raw)).isEmpty();
                } catch (JacksonException invalid) {
                    valid = false;
                }
                assertEquals(fixture.path("valid").asBoolean(false), valid, fixture.path("name").asString());
            }
        }
    }

    @Test
    void responsesNeverEchoInput() {
        var responses = logs.path("responses");
        assertFalse(responses.required("204").has("content"));
        var retry = responses.at("/429/headers/Retry-After");
        assertTrue(schemas.getSchema(retry.required("schema")).validate(retry.required("example")).isEmpty());
        for (String code : new String[]{"400", "413", "415", "429", "503"}) {
            var json = responses.required(code).path("content").path("application/json");
            var schema = schemas.getSchema(json.required("schema"));
            ObjectNode example = (ObjectNode) json.required("example").deepCopy();
            assertTrue(schema.validate(example).isEmpty());
            assertFalse(schema.validate(example.put("input", "synthetic")).isEmpty());
        }
    }
}
