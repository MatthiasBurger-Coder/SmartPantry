package de.smartpantry.http;

import java.time.Clock;
import java.util.UUID;
import java.util.concurrent.*;
import java.util.concurrent.atomic.AtomicInteger;
import org.junit.jupiter.api.Test;
import org.springframework.test.web.servlet.setup.MockMvcBuilders;
import static org.junit.jupiter.api.Assertions.*;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.post;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.*;

class HttpTest {
    private static final String LOG = "/api/telemetry/logs";
    private static final String USERS = "/api/v1/users";
    private static final String BATCH = JsonInput.JSON.readTree(HttpTest.class.getResourceAsStream("/openapi.json"))
            .path("paths").path(LOG).at("/post/requestBody/content/application~1json/examples/MOBILE/value").toString();

    @Test void headersAndBodiesBeforeLookup() throws Exception {
        var mvc = MockMvcBuilders.standaloneSetup(new Users(null, null)).build();
        var key = UUID.randomUUID().toString();
        for (String invalid : new String[]{"", "123", "aaaaaaaa-aaaa-1aaa-8aaa-aaaaaaaaaaaa"})
            mvc.perform(post(USERS).header("Idempotency-Key", invalid)).andExpect(status().isBadRequest());
        mvc.perform(post(USERS)).andExpect(status().isBadRequest());
        mvc.perform(post(USERS).header("Idempotency-Key", key, key)).andExpect(status().isBadRequest());
        for (String raw : new String[]{"[]","{","{} {}","{\"a\":{\"b\":1,\"b\":2}}"})
            mvc.perform(post(USERS).header("Idempotency-Key",key).contentType("application/json").content(raw))
                    .andExpect(status().isBadRequest());
        mvc.perform(post(USERS).header("Idempotency-Key",key).contentType("text/plain"))
                .andExpect(status().isUnsupportedMediaType());
        mvc.perform(post(USERS).header("Idempotency-Key",key).contentType("application/json").content(" ".repeat(65537)))
                .andExpect(status().is(413));
    }

    @Test void typedComparison() {
        var key = UUID.randomUUID();
        java.util.function.Function<String,String> hash = body ->
                ReplayStore.fingerprint("synthetic", "A", key, JsonInput.JSON.readTree(body));
        assertEquals(hash.apply("{\"x\":1,\"y\":{\"a\":1,\"b\":2}}"),
                hash.apply("{\"y\":{\"b\":2,\"a\":1},\"x\":1.0}"));
        var variants = java.util.List.of("1","\"1\"","9007199254740992","9007199254740993","[1,2]","[2,1]",
                "{}","{\"x\":null}","\" a\"","\"a\"","0.10000000000000000001","0.1");
        assertEquals(variants.size(), variants.stream().map(hash).distinct().count());
    }

    @Test void intakeLimitsAndAtomicity() throws Exception {
        var count = new AtomicInteger();
        var mvc = MockMvcBuilders.standaloneSetup(new Telemetry(e -> count.incrementAndGet(), Clock.systemUTC(), 2)).build();
        String full = BATCH + " ".repeat(65536 - BATCH.length());
        mvc.perform(post(LOG).contentType("application/json").content(full + " ")).andExpect(status().is(413));
        mvc.perform(post(LOG).contentType("application/json").header("Content-Encoding","gzip").content(full))
                .andExpect(status().is(415));
        mvc.perform(post(LOG).contentType("application/json").content(BATCH.replace("]}",",{}]}")))
                .andExpect(status().isBadRequest());
        assertEquals(0, count.get());
        mvc.perform(post(LOG).contentType("application/json").content(full)).andExpect(status().isNoContent());
        assertEquals(1, count.get());
    }

    @Test void oneBudgetAndConcurrentDuplicates() throws Exception {
        var count = new AtomicInteger();
        var mvc = MockMvcBuilders.standaloneSetup(new Telemetry(e -> count.incrementAndGet(), Clock.systemUTC(), 2)).build();
        try (var pool = Executors.newFixedThreadPool(4)) {
            var results = new java.util.ArrayList<Future<Integer>>();
            for (int i=0; i<30; i++) {
                String batch = i%2==0 ? BATCH : BATCH.replace("MOBILE","ADMIN");
                results.add(pool.submit(() -> mvc.perform(post(LOG).contentType("application/json").content(batch))
                        .andReturn().getResponse().getStatus()));
            }
            for (var result : results) assertEquals(204, result.get());
        }
        assertEquals(1, count.get());
        mvc.perform(post(LOG).header("X-Forwarded-For","192.0.2.1")).andExpect(status().is(429))
                .andExpect(header().exists("Retry-After"));
        mvc.perform(post(LOG).with(r -> { r.setRemoteAddr("192.0.2.1"); return r; })
                .contentType("application/json").content(BATCH)).andExpect(status().isNoContent());
    }

    @Test void failedHandoffDoesNotConsumeId() throws Exception {
        var calls = new AtomicInteger();
        var mvc = MockMvcBuilders.standaloneSetup(new Telemetry(e -> {
            if (calls.incrementAndGet()==1) throw new IllegalStateException();
        }, Clock.systemUTC(), 1)).build();
        for (int expected : new int[]{503,204,204})
            mvc.perform(post(LOG).contentType("application/json").content(BATCH)).andExpect(status().is(expected));
        assertEquals(2,calls.get());
    }

    @Test void evictionExpiryAndInstanceBoundaries() throws Exception {
        var time = new java.util.concurrent.atomic.AtomicLong();
        Clock clock = new Clock() {
            public java.time.ZoneId getZone() { return java.time.ZoneOffset.UTC; }
            public Clock withZone(java.time.ZoneId zone) { return this; }
            public java.time.Instant instant() { return java.time.Instant.ofEpochMilli(time.get()); }
        };
        var count = new AtomicInteger();
        de.smartpantry.logging.ClientSink output = e -> count.incrementAndGet();
        var mvc = MockMvcBuilders.standaloneSetup(new Telemetry(output,clock,1)).build();
        var other = MockMvcBuilders.standaloneSetup(new Telemetry(output,clock,1)).build();
        for (String data : new String[]{BATCH,BATCH,BATCH.replace("bbbbbbbb-","eeeeeeee-"),BATCH})
            mvc.perform(post(LOG).contentType("application/json").content(data)).andExpect(status().is(204));
        assertEquals(3,count.get());
        other.perform(post(LOG).contentType("application/json").content(BATCH)).andExpect(status().is(204));
        assertEquals(4,count.get());
        for (int i=4; i<30; i++) mvc.perform(post(LOG)).andExpect(status().is(415));
        time.set(59999);
        mvc.perform(post(LOG)).andExpect(status().is(429)).andExpect(header().string("Retry-After","1"));
        for (long offset : new long[]{60000,86399999,86400000}) {
            time.set(offset);
            mvc.perform(post(LOG).contentType("application/json").content(BATCH)).andExpect(status().is(204));
            assertEquals(offset == 86400000 ? 5 : 4, count.get());
        }
    }
}
