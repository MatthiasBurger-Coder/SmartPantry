package de.smartpantry;

import java.util.UUID;
import java.util.concurrent.*;

import jakarta.servlet.http.HttpServletRequest;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;
import org.junit.jupiter.api.extension.ExtendWith;
import org.junit.jupiter.params.ParameterizedTest;
import org.junit.jupiter.params.provider.ValueSource;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.boot.test.context.SpringBootTest;
import org.springframework.boot.test.system.CapturedOutput;
import org.springframework.boot.test.system.OutputCaptureExtension;
import org.springframework.context.annotation.Import;
import org.springframework.scheduling.annotation.Scheduled;
import org.springframework.test.web.servlet.MockMvc;
import org.springframework.test.web.servlet.setup.MockMvcBuilders;
import org.springframework.web.bind.annotation.GetMapping;
import org.springframework.web.bind.annotation.RestController;
import org.springframework.web.context.WebApplicationContext;
import tools.jackson.databind.json.JsonMapper;

import static org.junit.jupiter.api.Assertions.*;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.*;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.*;

@SpringBootTest(properties = "spring.datasource.url=jdbc:h2:mem:requestLog")
@Import({RequestLoggingTest.Probe.class, RequestLoggingTest.Job.class})
@ExtendWith(OutputCaptureExtension.class)
class RequestLoggingTest {
    private MockMvc mvc;

    static class Job {
        @Scheduled(cron = "-")
        public void fail() { throw new IllegalStateException("synthetic-secret\r\nreceipt"); }
    }

    @RestController
    static class Probe {
        private final Job job;
        private final CyclicBarrier barrier = new CyclicBarrier(2);

        Probe(Job job) { this.job = job; }

        @GetMapping("/probe")
        String call(HttpServletRequest request) throws Exception {
            if (request.getParameter("overlap") != null) barrier.await(5, TimeUnit.SECONDS);
            if (request.getParameter("fail") != null) job.fail();
            return RequestLogging.correlationId(request).toString();
        }

        @GetMapping("/async")
        Callable<String> async() { return () -> { job.fail(); return ""; }; }
    }

    @BeforeEach
    void configure(@Autowired WebApplicationContext context, @Autowired CorrelationFilter filter) {
        mvc = MockMvcBuilders.webAppContextSetup(context).addFilters(filter).build();
    }

    @ParameterizedTest
    @ValueSource(ints = {0, 1})
    void isolatesCallers(int failing, CapturedOutput output) throws Exception {
        var ids = new String[]{UUID.randomUUID().toString(), UUID.randomUUID().toString()};
        try (var pool = Executors.newFixedThreadPool(2)) {
            var admin = pool.submit(() -> execute(ids[0], failing == 0));
            var mobile = pool.submit(() -> execute(ids[1], failing == 1));
            admin.get();
            mobile.get();
        }
        var fresh = mvc.perform(get("/probe")).andExpect(status().isOk()).andReturn().getResponse();
        assertEquals(fresh.getHeader(CorrelationFilter.HEADER), fresh.getContentAsString());
        for (String id : ids) assertNotEquals(id, fresh.getContentAsString());
        assertEvent(output, "REQUEST_FAILED", ids[failing]);
    }

    private Void execute(String id, boolean fail) throws Exception {
        var call = get("/probe").header(CorrelationFilter.HEADER, id).param("overlap", "1");
        if (fail) call.param("fail", "1");
        var result = mvc.perform(call).andExpect(status().is(fail ? 500 : 200))
                .andExpect(content().string(fail ? "" : id)).andReturn();
        assertNull(RequestLogging.correlationId(result.getRequest()));
        return null;
    }

    @Test
    void asyncCompletion(CapturedOutput output) throws Exception {
        var start = mvc.perform(get("/async")).andExpect(request().asyncStarted()).andReturn();
        var result = mvc.perform(asyncDispatch(start)).andExpect(status().isInternalServerError()).andReturn();
        assertNull(RequestLogging.correlationId(result.getRequest()));
        assertEvent(output, "REQUEST_FAILED", result.getResponse().getHeader(CorrelationFilter.HEADER));
    }

    @Test
    void scheduledFailure(@Autowired Job job, CapturedOutput output) {
        assertThrows(IllegalStateException.class, job::fail);
        assertEvent(output, "OPERATION_FAILED", null);
    }

    private void assertEvent(CapturedOutput output, String code, String id) {
        assertFalse(output.getAll().contains("synthetic-secret"));
        var lines = output.getOut().lines().filter(line -> line.startsWith("{")).toList();
        assertEquals(1, lines.size());
        var record = new JsonMapper().readTree(lines.getFirst());
        assertEquals("BACKEND", record.required("source").asString());
        assertEquals("ERROR", record.required("level").asString());
        assertEquals(code, record.required("eventCode").asString());
        assertEquals(id == null ? 5 : 6, record.size());
        if (id != null) assertEquals(id, record.required("correlationId").asString());
    }
}
