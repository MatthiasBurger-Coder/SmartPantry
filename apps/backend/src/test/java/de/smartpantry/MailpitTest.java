package de.smartpantry;

import org.junit.jupiter.api.Tag;
import org.junit.jupiter.api.Test;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.boot.test.context.SpringBootTest;
import org.springframework.mail.SimpleMailMessage;
import org.springframework.mail.javamail.JavaMailSenderImpl;
import tools.jackson.databind.json.JsonMapper;

import java.net.URI;
import java.net.http.HttpClient;
import java.net.http.HttpRequest;
import java.net.http.HttpResponse;
import java.time.Duration;
import java.util.UUID;

import static org.junit.jupiter.api.Assertions.assertEquals;

@Tag("mailpit")
@SpringBootTest(properties = "spring.datasource.url=jdbc:h2:mem:mailpit")
class MailpitTest {
    private final HttpClient client = HttpClient.newHttpClient();

    @Test
    void deliversToLocalInbox(@Autowired JavaMailSenderImpl sender) throws Exception {
        assertEquals("mailpit", sender.getHost());
        assertEquals(1025, sender.getPort());

        var recipient = UUID.randomUUID() + "@example.invalid";
        var mail = new SimpleMailMessage();
        mail.setFrom("smartpantry@example.invalid");
        mail.setTo(recipient);
        mail.setSubject("SmartPantry – lokaler Versandtest");
        mail.setText("Der lokale E-Mail-Versand funktioniert.");
        sender.send(mail);

        var json = new JsonMapper();
        var messages = json.readTree(get("search?query=to:" + recipient)).path("messages");
        assertEquals(1, messages.size());
        var received = json.readTree(get("message/" + messages.get(0).path("ID").asString()));
        assertEquals(recipient, received.path("To").get(0).path("Address").asString());
        assertEquals(mail.getSubject(), received.path("Subject").asString());
        assertEquals(mail.getText(), received.path("Text").asString().strip());
    }

    private String get(String path) throws Exception {
        var request = HttpRequest.newBuilder(URI.create("http://mailpit:8025/api/v1/" + path))
                .timeout(Duration.ofSeconds(5)).build();
        var response = client.send(request, HttpResponse.BodyHandlers.ofString());
        assertEquals(200, response.statusCode());
        return response.body();
    }
}
