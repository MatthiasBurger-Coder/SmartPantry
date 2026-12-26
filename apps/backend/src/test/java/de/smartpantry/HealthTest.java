package de.smartpantry;

import tools.jackson.databind.json.JsonMapper;
import org.junit.jupiter.api.Test;
import org.springframework.boot.test.context.SpringBootTest;
import org.springframework.boot.test.web.server.LocalServerPort;

import java.net.URI;
import java.net.http.HttpClient;
import java.net.http.HttpRequest;
import java.net.http.HttpResponse;

import static org.junit.jupiter.api.Assertions.assertEquals;
import static org.junit.jupiter.api.Assertions.assertFalse;

@SpringBootTest(
        webEnvironment = SpringBootTest.WebEnvironment.RANDOM_PORT,
        properties = "spring.datasource.url=jdbc:h2:mem:health"
)
class HealthTest {
    @Test
    void exposesHealthWithoutDetails(@LocalServerPort int port) throws Exception {
        var url = URI.create("http://localhost:" + port + "/api/health");
        var request = HttpRequest.newBuilder(url).build();
        var response = HttpClient.newHttpClient().send(request, HttpResponse.BodyHandlers.ofString());

        assertEquals(200, response.statusCode());
        var health = new JsonMapper().readTree(response.body());
        assertEquals("UP", health.path("status").asString());
        assertFalse(health.has("components"));
    }
}
