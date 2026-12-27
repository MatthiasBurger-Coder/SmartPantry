package de.smartpantry.logging;

import java.io.IOException;
import java.net.URI;
import java.net.http.HttpClient;
import java.net.http.HttpRequest;
import java.net.http.HttpResponse;
import java.time.Duration;
import java.util.concurrent.ArrayBlockingQueue;
import java.util.concurrent.ThreadPoolExecutor;
import java.util.concurrent.TimeUnit;
import tools.jackson.databind.json.JsonMapper;

/** Ein laufender Versand, höchstens 32 wartende Ereignisse. Keine Rekursion bei Fehlern. */
final class OtlpExporter implements AutoCloseable {
    private static final Duration TIMEOUT = Duration.ofSeconds(2);
    private final ThreadPoolExecutor worker = new ThreadPoolExecutor(1, 1, 0, TimeUnit.SECONDS,
            new ArrayBlockingQueue<>(32), Thread.ofPlatform().daemon().factory(),
            new ThreadPoolExecutor.DiscardPolicy());
    private final HttpClient client = HttpClient.newBuilder().connectTimeout(TIMEOUT).build();
    private final URI endpoint;
    private final JsonMapper json = new JsonMapper();

    OtlpExporter(String url) { endpoint = URI.create(url); }

    void submit(String event) {
        worker.execute(() -> {
            try {
                var payload = json.createObjectNode();
                payload.putArray("resourceLogs").addObject().putArray("scopeLogs").addObject()
                        .putArray("logRecords").addObject().put("severityText", "ERROR")
                        .putObject("body").put("stringValue", event);
                var request = HttpRequest.newBuilder(endpoint).timeout(TIMEOUT)
                        .header("Content-Type", "application/json")
                        .POST(HttpRequest.BodyPublishers.ofString(payload.toString())).build();
                client.send(request, HttpResponse.BodyHandlers.discarding());
            } catch (InterruptedException stopped) {
                Thread.currentThread().interrupt();
            } catch (IOException | RuntimeException ignored) {
                // Best Effort. Keine Weitergabe an den lokalen Logger.
            }
        });
    }

    @Override public void close() {
        worker.shutdownNow();
        client.shutdownNow();
    }
}
