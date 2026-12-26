package de.smartpantry;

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
        var body = mvc.perform(get("/api/health").accept(MediaType.APPLICATION_JSON))
                .andExpect(status().isOk())
                .andExpect(content().contentTypeCompatibleWith(MediaType.APPLICATION_JSON))
                .andReturn().getResponse().getContentAsString();
        assertPublicHealth(body);
        mvc.perform(get("/api/unknown")).andExpect(status().isNotFound());

        var changed = json.readTree(body).asObject();
        changed.put("status", "DOWN");
        assertThrows(AssertionError.class, () -> assertPublicHealth(changed.toString()));
        changed.put("status", "UP");
        changed.putObject("components");
        assertThrows(AssertionError.class, () -> assertPublicHealth(changed.toString()));
        assertPublicHealth(body);
    }

    private void assertPublicHealth(String body) {
        assertEquals(json.readTree("{\"status\":\"UP\"}"), json.readTree(body));
    }
}
