package de.smartpantry.logging;

import java.net.InetSocketAddress;
import java.nio.file.*;
import java.time.*;
import java.util.UUID;
import java.util.concurrent.*;
import com.sun.net.httpserver.HttpServer;
import org.junit.jupiter.api.Test;
import org.junit.jupiter.api.io.TempDir;
import org.springframework.test.web.servlet.MockMvc;
import org.springframework.test.web.servlet.setup.MockMvcBuilders;
import org.springframework.web.bind.annotation.GetMapping;
import org.springframework.web.bind.annotation.RestController;
import tools.jackson.databind.json.JsonMapper;

import static org.junit.jupiter.api.Assertions.*;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.get;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.*;

class OutputTest {
    private static final class TestClock extends Clock {
        private Instant now = Instant.parse("2026-01-01T10:00:00Z");
        @Override public ZoneId getZone() { return ZoneOffset.UTC; }
        @Override public Clock withZone(ZoneId zone) { return Clock.fixed(now, zone); }
        @Override public Instant instant() { return now; }
    }

    @Test
    void rotatesPurgesWhileIdleAndCleansOnRestart(@TempDir Path dir) throws Exception {
        var clock = new TestClock();
        var first = dir.resolve("events-2026-01-01.jsonl");
        var second = dir.resolve("events-2026-01-03.jsonl");
        try (var archive = new LocalArchive(dir, clock)) {
            archive.append("{\"timestamp\":\"2099-01-01T00:00:00Z\"}");
            clock.now = clock.now.plus(Duration.ofDays(2));
            archive.append("{}");
            assertTrue(Files.exists(first));
            assertEquals("{}\n", Files.readString(second));
            clock.now = clock.now.plus(Duration.ofDays(5));
            archive.purge();
            assertFalse(Files.exists(first));
            assertTrue(Files.exists(second));
        }
        clock.now = clock.now.plus(Duration.ofDays(2));
        try (var restarted = new LocalArchive(dir, clock)) {
            assertFalse(Files.exists(second));
        }
    }

    @RestController
    record BusinessProbe(AppLogger logger, UUID id) {
        @GetMapping("/probe")
        String call() {
            logger.error(AppLogger.Failure.REQUEST_FAILED, id);
            return "unchanged";
        }
    }

    private void verifyResponse(MockMvc mvc) throws Exception {
        mvc.perform(get("/probe")).andExpect(status().isOk()).andExpect(content().string("unchanged"));
    }

    @Test
    void timeoutAndSaturationDoNotBlockLocalOutput(@TempDir Path dir) throws Exception {
        var received = new LinkedBlockingQueue<String>();
        var collector = HttpServer.create(new InetSocketAddress("127.0.0.1", 0), 0);
        var release = new CountDownLatch(1);
        var executor = Executors.newVirtualThreadPerTaskExecutor();
        collector.setExecutor(executor);
        collector.createContext("/v1/logs", exchange -> {
            try (exchange) {
                received.add(new String(exchange.getRequestBody().readAllBytes(), java.nio.charset.StandardCharsets.UTF_8));
                try { release.await(8, TimeUnit.SECONDS); }
                catch (InterruptedException stopped) { Thread.currentThread().interrupt(); }
                exchange.sendResponseHeaders(503, -1);
            }
        });
        collector.start();
        String url = "http://127.0.0.1:" + collector.getAddress().getPort() + "/v1/logs";
        var id = UUID.randomUUID();
        var json = new JsonMapper();
        var clock = new TestClock();
        try (var disabled = new Slf4jAppLoggerAdapter(clock, json, "", dir.toString());
             var enabled = new Slf4jAppLoggerAdapter(clock, json, url, dir.toString())) {
            verifyResponse(MockMvcBuilders.standaloneSetup(new BusinessProbe(disabled, id)).build());
            assertTrue(received.isEmpty());
            var mvc = MockMvcBuilders.standaloneSetup(new BusinessProbe(enabled, id)).build();
            verifyResponse(mvc);
            var data = json.readTree(received.poll(4, TimeUnit.SECONDS));
            var event = data.at("/resourceLogs/0/scopeLogs/0/logRecords/0/body/stringValue").asString();
            assertEquals(id.toString(), json.readTree(event).required("correlationId").asString());
            assertTimeoutPreemptively(Duration.ofSeconds(2), () -> {
                for (int i = 0; i < 50; i++) verifyResponse(mvc);
            });
            assertNotNull(received.poll(4, TimeUnit.SECONDS), "Nach Timeout muss der Worker fortfahren");
            release.countDown();
            assertNotNull(received.poll(4, TimeUnit.SECONDS));
            assertEquals(52, Files.readAllLines(dir.resolve("events-2026-01-01.jsonl")).size());
        } finally {
            release.countDown();
            collector.stop(0);
            executor.close();
        }
    }
}
