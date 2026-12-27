package de.smartpantry;

import com.networknt.schema.SchemaRegistry;
import com.networknt.schema.SpecificationVersion;
import org.junit.jupiter.api.Test;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.boot.test.context.SpringBootTest;
import org.springframework.http.MediaType;
import org.springframework.test.web.servlet.setup.MockMvcBuilders;
import org.springframework.web.context.WebApplicationContext;
import tools.jackson.databind.json.JsonMapper;

import static org.junit.jupiter.api.Assertions.*;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.get;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.*;

@SpringBootTest(properties = "spring.datasource.url=jdbc:h2:mem:healthMvc")
class HealthMvcTest {
    private final JsonMapper json = new JsonMapper();

    @Test
    void exposesOnlyPublicHealth(@Autowired WebApplicationContext context) throws Exception {
        var mvc = MockMvcBuilders.webAppContextSetup(context).build();
        var response = mvc.perform(get("/api/health").accept(MediaType.APPLICATION_JSON))
                .andExpect(status().isOk())
                .andExpect(content().contentTypeCompatibleWith(MediaType.APPLICATION_JSON))
                .andReturn().getResponse();
        var body = response.getContentAsString();
        var media = MediaType.parseMediaType(response.getContentType());
        var type = media.getType() + "/" + media.getSubtype();
        assertContract(response.getStatus(), type, body);
        assertPublicHealth(body);
        mvc.perform(get("/api/unknown")).andExpect(status().isNotFound());

        var changed = json.readTree(body).asObject();
        changed.remove("status");
        var missing = assertThrows(AssertionError.class,
                () -> assertContract(200, type, changed.toString()));
        assertTrue(missing.getMessage().contains("GET /api/health"));
        assertTrue(missing.getMessage().contains("status"));
        assertThrows(AssertionError.class, () -> assertContract(201, type, body));
        assertThrows(AssertionError.class, () -> assertContract(200, "text/html", body));
        assertContract(200, type, body);
        changed.put("status", "DOWN");
        assertThrows(AssertionError.class, () -> assertPublicHealth(changed.toString()));
        changed.put("status", "UP");
        changed.putObject("components");
        assertThrows(AssertionError.class, () -> assertPublicHealth(changed.toString()));
        assertPublicHealth(body);
    }

    private void assertContract(int code, String media, String body) {
        var api = json.readTree(getClass().getResourceAsStream("/openapi.json"));
        var operation = "GET /api/health " + code + " " + media;
        var schema = api.at("/paths/~1api~1health/get/responses").path(Integer.toString(code))
                .path("content").path(media).path("schema");
        assertTrue(schema.isObject(), operation);
        var definition = schema.deepCopy().asObject();
        definition.set("components", api.required("components"));
        var errors = SchemaRegistry.withDefaultDialect(SpecificationVersion.DRAFT_2020_12)
                .getSchema(definition).validate(json.readTree(body));
        assertTrue(errors.isEmpty(), () -> operation + " " + errors);
    }

    private void assertPublicHealth(String body) {
        assertEquals(json.readTree("{\"status\":\"UP\"}"), json.readTree(body));
    }
}
