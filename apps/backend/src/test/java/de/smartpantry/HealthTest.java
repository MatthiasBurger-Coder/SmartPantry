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

    @Test
    void streamsWithoutContentLength(@LocalServerPort int port) throws Exception {
        var mapper = new JsonMapper();
        var example = mapper.readTree(getClass().getResourceAsStream("/openapi.json"))
                .at("/paths/~1api~1telemetry~1logs/post/requestBody/content/application~1json/examples/ADMIN/value").toString();
        try (var client = HttpClient.newHttpClient()) {
            for (int length : new int[]{65536,65537}) {
                var bytes = (example + " ".repeat(length - example.length())).getBytes(java.nio.charset.StandardCharsets.UTF_8);
                var stream = HttpRequest.BodyPublishers.ofInputStream(() -> new java.io.ByteArrayInputStream(bytes));
                assertEquals(-1, stream.contentLength());
                var request = HttpRequest.newBuilder(URI.create("http://localhost:" + port + "/api/telemetry/logs"))
                        .header("Content-Type","application/json").POST(stream).build();
                var response = client.send(request, HttpResponse.BodyHandlers.ofString());
                assertEquals(length == 65536 ? 204 : 413, response.statusCode());
            }
        }
    }
}
