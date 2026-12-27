package de.smartpantry.http;

import com.networknt.schema.SchemaRegistry;
import com.networknt.schema.SpecificationVersion;
import de.smartpantry.registration.Registration;
import tools.jackson.databind.JsonNode;
import tools.jackson.databind.node.ObjectNode;
import java.time.*;
import java.util.*;
import java.util.concurrent.*;
import org.junit.jupiter.api.*;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.boot.test.context.*;
import org.springframework.context.annotation.*;
import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.mail.*;
import org.springframework.mail.javamail.JavaMailSenderImpl;
import org.springframework.mock.web.*;
import org.springframework.test.web.servlet.*;
import org.springframework.test.web.servlet.request.*;
import org.springframework.test.web.servlet.setup.MockMvcBuilders;
import org.springframework.transaction.support.TransactionTemplate;
import org.springframework.web.context.WebApplicationContext;
import static org.junit.jupiter.api.Assertions.*;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.*;

@SpringBootTest(properties = {
    "smartpantry.code-secret=only-for-synthetic-test-data-123456",
    "smartpantry.replay-secrets=synthetic-only-replay-secret-for-tests",
    "smartpantry.terms-version=B", "smartpantry.terms-text=Testbedingungen",
    "smartpantry.web-origins=https://test.invalid"
})
abstract class AccountPostgresCases {
    static final String EMAIL = "new@example.invalid";
    static final String PASS = "only-for-local-tests";
    static final String VERIFY = "/api/v1/email-verifications";
    static final String SESSION = "/api/v1/session";
    static final String ADDRESS = "{\"email\":\"" + EMAIL + "\"}";
    static final String LOGIN = "{\"email\":\"" + EMAIL + "\",\"password\":\"" + PASS + "\"}";
    static final String ORIGIN = "https://test.invalid";

    static class MutableTime extends Clock {
        volatile long seconds;
        public ZoneId getZone() { return ZoneOffset.UTC; }
        public Clock withZone(ZoneId zone) { return Clock.fixed(instant(), zone); }
        public Instant instant() { return Instant.EPOCH.plusSeconds(seconds); }
    }

    @TestConfiguration
    static class Time {
        @Bean @Primary MutableTime time() { return new MutableTime(); }
    }

    @Autowired MutableTime clock;
    @Autowired WebApplicationContext context;
    @Autowired ChallengeStore codes;
    @Autowired JdbcTemplate db;
    @Autowired TransactionTemplate tx;
    @Autowired Registration registration;
    MockMvc mvc;
    UUID user;
    String code;
    int sends;
    boolean fail;

    @BeforeEach void setup() {
        mvc = MockMvcBuilders.webAppContextSetup(context).build();
        assertEquals("registration_test", db.queryForObject("SELECT current_database()", String.class));
        assertEquals(18, db.queryForObject("SELECT current_setting('server_version_num')::int / 10000", Integer.class));
        db.execute("TRUNCATE email_challenge, access_limit, account_session, registration_replay, user_credentials, user_account");
        clock.seconds = 0;
        user = registration.register(new Registration.Request("Test", EMAIL, PASS, true, null,null,null,null,null,null,null));
    }

    MockHttpServletResponse call(MockHttpServletRequestBuilder request, int expected) throws Exception {
        var result = mvc.perform(request.secure(true).contentType("application/json")).andReturn().getResponse();
        assertEquals(expected, result.getStatus());
        return result;
    }

    void deliver() {
        tx.executeWithoutResult(status -> codes.deliver(new JavaMailSenderImpl() {
            @Override public void send(SimpleMailMessage message) {
                sends++;
                var matcher = java.util.regex.Pattern.compile("[0-9]{8}").matcher(message.getText());
                assertTrue(matcher.find());
                if (code != null) assertTrue(code.equals(matcher.group()));
                code = matcher.group();
                if (fail) throw new MailSendException("synthetic");
            }
        }));
    }

    MockHttpServletRequestBuilder verify(String value) {
        return post(VERIFY).content("{\"email\":\"" + EMAIL + "\",\"code\":\"" + value + "\"}");
    }

    MockHttpServletRequestBuilder nativeLogin() {
        return post(SESSION).content(LOGIN).header("X-Client","android");
    }

    UUID version() { return db.queryForObject("SELECT version FROM email_challenge", UUID.class); }

    @Test void restartUsesOnlyLatestJob() throws Exception {
        UUID old = version();
        clock.seconds = 60;
        call(post(VERIFY + "/resend").content(ADDRESS), 202);
        assertNotEquals(old, version());
        codes = new ChallengeStore(db, tx, clock, context.getBean(de.smartpantry.registration.AccountPolicy.class),
                "only-for-synthetic-test-data-123456", context.getBeanProvider(org.springframework.mail.javamail.JavaMailSender.class));
        deliver();
        deliver();
        assertEquals(1, sends);
        call(verify(code), 204);
        call(post(VERIFY + "/resend").content(ADDRESS), 202);
        assertEquals(0, db.queryForObject("SELECT count(*) FROM email_challenge", Integer.class));
    }

    @Test void unsentMaterialExpiresWithoutMailServer() {
        clock.seconds = 900;
        codes.expire();
        deliver();
        assertEquals(0, sends);
        assertEquals("EXPIRED", db.queryForObject("SELECT delivery FROM email_challenge WHERE material IS NULL", String.class));
    }

    @Test void rejectMalformedAndInsecure() throws Exception {
        call(post(VERIFY).content(ADDRESS),400);
        call(verify("123"),400);
        call(post(VERIFY + "/resend").content(LOGIN),400);
        assertEquals(403, mvc.perform(nativeLogin().contentType("application/json")).andReturn().getResponse().getStatus());
        call(nativeLogin().header("Cookie","other=1"),403);
    }

    @Test void retryAndRecovery() throws Exception {
        fail = true;
        deliver();
        clock.seconds = 29;
        deliver();
        assertEquals(1, sends);
        clock.seconds = 30;
        deliver();
        clock.seconds = 119;
        deliver();
        assertEquals(2, sends);
        clock.seconds = 120;
        deliver();
        assertEquals(3, sends);
        assertEquals("FAILED", db.queryForObject("SELECT delivery FROM email_challenge WHERE material IS NULL", String.class));
        UUID old = version();
        call(post(VERIFY + "/resend").content(ADDRESS), 202);
        assertNotEquals(old, version());
        fail = false;
        code = null;
        deliver();
        assertEquals(4, sends);
        assertEquals("SENT", db.queryForObject("SELECT delivery FROM email_challenge WHERE material IS NULL", String.class));
    }

    @Test void replacementAndExpiry() throws Exception {
        deliver();
        UUID first = version();
        clock.seconds = 59;
        call(post(VERIFY + "/resend").content(ADDRESS), 202);
        assertEquals(first, version());
        clock.seconds++;
        call(post(VERIFY + "/resend").content(ADDRESS), 202);
        assertNotEquals(first, version());
        call(verify(code), 422);
        code = null;
        deliver();
        clock.seconds = 960;
        call(verify(code), 422);
        call(nativeLogin(), 401);
    }

    @Test void exhaustedAndThrottled() throws Exception {
        deliver();
        for (int i=0; i<5; i++) call(verify(code.equals("00000000") ? "00000001" : "00000000"), 422);
        assertNotNull(call(verify(code), 429).getHeader("Retry-After"));
        clock.seconds = 60;
        call(verify(code), 422);
        for (int i=0; i<20; i++) call(post(VERIFY + "/resend").content(ADDRESS.replace("new", "unknown"+i)), 202);
        call(post(VERIFY + "/resend").content(ADDRESS), 429);
    }

    @Test void concurrentWorkersSendOnce() throws Exception {
        try (var pool = Executors.newFixedThreadPool(2)) {
            var barrier = new CyclicBarrier(2);
            Callable<Void> run = () -> {
                barrier.await(5, TimeUnit.SECONDS);
                deliver();
                return null;
            };
            var first = pool.submit(run);
            var second = pool.submit(run);
            first.get();
            second.get();
        }
        assertEquals(1, sends);
        assertEquals(0, db.queryForObject("SELECT count(material) FROM email_challenge", Integer.class));
    }

    @Test void lastValidSecondAndFourthFailure() throws Exception {
        deliver();
        for (int i=0; i<4; i++) call(verify(code.equals("00000000") ? "00000001" : "00000000"), 422);
        clock.seconds = 899;
        call(verify(code), 204);
        assertEquals(0, db.queryForObject("SELECT count(*) FROM account_session", Integer.class));
    }

    @Test void lockedAndDisabledCannotVerifyOrReplace() throws Exception {
        deliver();
        UUID initial = version();
        clock.seconds = 90;
        for (String status : List.of("LOCKED", "DISABLED")) {
            db.update("UPDATE user_credentials SET status=?", status);
            call(verify(code),422);
            call(post(VERIFY + "/resend").content(ADDRESS),202);
            assertEquals(initial, version());
            assertEquals(status, db.queryForObject("SELECT status FROM user_credentials", String.class));
        }
    }

    @Test void confirmationAndReplacementAreSerialized() throws Exception {
        deliver();
        UUID initial = version();
        clock.seconds = 60;
        try (var pool = Executors.newFixedThreadPool(2)) {
            var barrier = new CyclicBarrier(2);
            var confirm = pool.submit(() -> {
                barrier.await(5, TimeUnit.SECONDS);
                return mvc.perform(verify(code).contentType("application/json")).andReturn().getResponse().getStatus();
            });
            var replace = pool.submit(() -> {
                barrier.await(5, TimeUnit.SECONDS);
                return call(post(VERIFY + "/resend").content(ADDRESS),202);
            });
            replace.get();
            int status = confirm.get();
            boolean verified = db.queryForObject("SELECT email_verified FROM user_account", Boolean.class);
            if (verified) {
                assertEquals(204, status);
                assertEquals(0, db.queryForObject("SELECT count(*) FROM email_challenge", Integer.class));
            } else {
                assertEquals(422, status);
                assertNotEquals(initial, version());
            }
        }
    }

    @Test void concurrentConsumption() throws Exception {
        db.update("UPDATE email_challenge SET digest=?", codes.digest(user, version(), "01234567"));
        try (var pool = Executors.newFixedThreadPool(2)) {
            var barrier = new CyclicBarrier(2);
            Callable<Integer> submit = () -> {
                barrier.await(5, TimeUnit.SECONDS);
                return mvc.perform(verify("01234567").contentType("application/json")).andReturn().getResponse().getStatus();
            };
            var a = pool.submit(submit);
            var b = pool.submit(submit);
            assertEquals(Set.of(204,422), Set.of(a.get(), b.get()));
        }
        assertEquals(0, db.queryForObject("SELECT count(*) FROM account_session", Integer.class));
    }

    @Test void termsAndReplay() throws Exception {
        String body = LOGIN.replace("new@", "terms@").replace("}", ",\"displayName\":\"Test\",\"termsAccepted\":true}");
        String key = UUID.randomUUID().toString();
        var request = post("/api/v1/users").content(body).header("Idempotency-Key", key);
        assertTrue(call(request.header("Terms-Version","A"), 409).getContentAsString().contains("TERMS_CHANGED"));
        assertEquals(1, db.queryForObject("SELECT count(*) FROM email_challenge", Integer.class));
        var accepted = post("/api/v1/users").content(body).header("Idempotency-Key", key).header("Terms-Version","B");
        var first = call(accepted, 201);
        var users = context.getBean(Users.class);
        org.springframework.test.util.ReflectionTestUtils.setField(users,"version","C");
        try {
            assertEquals(first.getContentAsString(), call(accepted, 201).getContentAsString());
        } finally { org.springframework.test.util.ReflectionTestUtils.setField(users,"version","B"); }
        assertEquals(2, db.queryForObject("SELECT count(*) FROM email_challenge", Integer.class));
    }

    @Test void denialAndLimits() throws Exception {
        call(nativeLogin(), 401);
        for (String status : List.of("LOCKED", "DISABLED")) {
            db.update("UPDATE user_credentials SET status=?", status);
            call(nativeLogin(), 401);
        }
        for (int i=0; i<2; i++) call(nativeLogin(),401);
        call(nativeLogin(),429);
        clock.seconds = 60;
        for (int i=0; i<20; i++) call(nativeLogin().content(LOGIN.replace("new@", "missing"+i+"@")),401);
        call(nativeLogin(),429);
    }

    String login() throws Exception {
        var response = call(nativeLogin(), 200);
        assertEquals("no-store", response.getHeader("Cache-Control"));
        assertNull(response.getHeader("Set-Cookie"));
        return "Bearer " + JsonInput.JSON.readTree(response.getContentAsString()).get("token").asString();
    }

    @Test void sessionBoundaries() throws Exception {
        deliver();
        call(verify(code),204);
        call(nativeLogin().content(LOGIN.replace(PASS,"wrong")),401);
        String first = login(), second = login();
        for (int i=0; i<2; i++) call(delete(SESSION).header("Authorization", first),204);
        call(get(SESSION).header("Authorization", first),401);
        assertEquals("1800000", call(get(SESSION).header("Authorization", second),200)
                .getHeader("X-Session-Remaining-Ms"));
        clock.seconds = 1800;
        call(get(SESSION).header("Authorization", second),401);
        String third = login();
        for (int i=0; i<48; i++) {
            clock.seconds += 1799;
            call(get(SESSION).header("Authorization", third),200);
        }
        assertEquals("48000", call(get(SESSION).header("Authorization", third),200)
                .getHeader("X-Session-Remaining-Ms"));
        clock.seconds = 1800 + 86400;
        call(get(SESSION).header("Authorization", third),401);
        String fourth = login();
        db.update("UPDATE user_credentials SET status='DISABLED'");
        call(get(SESSION).header("Authorization", fourth),401);
    }

    @Test void browserBoundaries() throws Exception {
        deliver();
        call(verify(code),204);
        call(nativeLogin().header("Origin", ORIGIN),403);
        call(post(SESSION).content(LOGIN).header("Origin", ORIGIN),403);
        var web = call(post(SESSION).content(LOGIN).header("Origin",ORIGIN).header("X-Client","web"),200);
        var cookie = web.getCookie("sp_session");
        assertEquals("1800000", web.getHeader("X-Session-Remaining-Ms"));
        assertTrue(cookie.isHttpOnly() && cookie.getSecure());
        assertFalse(web.getContentAsString().contains("token"));
        call(delete(SESSION).cookie(cookie).header("Origin","https://foreign.invalid").header("X-Client","web"),403);
        call(get(SESSION).cookie(cookie).header("Authorization","Bearer invalid"),400);
        call(get(SESSION).cookie(cookie),200);
        call(delete(SESSION).cookie(cookie).header("Origin",ORIGIN).header("X-Client","web"),204);
        call(get(SESSION).cookie(cookie),401);
    }

    private static final String PROFILE = "/api/v1/me/profile";
    private static final String CONTACT = """
            {"displayName":"Alex","firstName":"A","lastName":"B","phoneNumber":"+493511234",
             "address":{"street":"Testweg","houseNumber":"12a","postalCode":"01067","city":"Dresden",
                        "countryCode":"DE","addressAddition":"Haus B"}}
            """;

    private JsonNode profileCall(MockHttpServletRequestBuilder request, int status) throws Exception {
        var result = mvc.perform(request.secure(true).contentType("application/json")).andReturn();
        var response = result.getResponse();
        assertEquals(status == 200 ? "1800000" : null, response.getHeader("X-Session-Remaining-Ms"));
        assertEquals(status, response.getStatus());
        assertEquals("no-store", response.getHeader("Cache-Control"));
        var api = JsonInput.JSON.readTree(getClass().getResourceAsStream("/openapi.json"));
        var operation = api.path("paths").required(PROFILE).required(result.getRequest()
                .getMethod().toLowerCase(Locale.ROOT));
        var definition = operation.required("responses").required(Integer.toString(status));
        if (response.getContentAsByteArray().length == 0) {
            assertFalse(definition.has("content"));
            return null;
        }
        var body = JsonInput.JSON.readTree(response.getContentAsByteArray());
        var schema = JsonInput.JSON.createObjectNode();
        schema.set("components", api.required("components"));
        schema.setAll((ObjectNode) definition.required("content").required("application/json").required("schema"));
        var validator = SchemaRegistry.withDefaultDialect(SpecificationVersion.DRAFT_2020_12).getSchema(schema);
        assertTrue(validator.validate(body).isEmpty(), "Antwort weicht vom Profilvertrag ab");
        return body;
    }

    private JsonNode readProfile(String token) throws Exception {
        return profileCall(get(PROFILE).header("Authorization", token), 200);
    }

    private JsonNode updateProfile(String token, String patch) throws Exception {
        var result = profileCall(patch(PROFILE).header("Authorization", token).content(patch), 200);
        assertEquals(result, readProfile(token));
        return result;
    }

    @Test void profileReplacementAndDeletion() throws Exception {
        deliver();
        call(verify(code), 204);
        String token = login();
        var result = updateProfile(token, CONTACT);
        assertEquals(EMAIL, result.get("email").asString());
        assertEquals("01067", result.at("/address/postalCode").asString());
        assertEquals("12a", result.at("/address/houseNumber").asString());
        assertEquals("Haus B", result.at("/address/addressAddition").asString());
        db.update("UPDATE user_account SET phone_verified=TRUE,validated_by_provider=TRUE");
        var cleared = updateProfile(token, "{\"firstName\":null}");
        assertTrue(cleared.get("firstName").isNull());
        assertEquals("B", cleared.get("lastName").asString());
        assertTrue(db.queryForObject("SELECT phone_verified AND validated_by_provider FROM user_account", Boolean.class));
        assertTrue(updateProfile(token, "{\"lastName\":null}").get("lastName").isNull());
        cleared = updateProfile(token, "{\"phoneNumber\":null}");
        assertTrue(cleared.get("phoneNumber").isNull());
        assertEquals(result.get("address"), cleared.get("address"));
        assertTrue(db.queryForObject("SELECT NOT phone_verified AND validated_by_provider FROM user_account", Boolean.class));
        var replacement = (ObjectNode) result.get("address");
        replacement.remove("addressAddition");
        replacement.put("houseNumber", "14");
        var changed = updateProfile(token, "{\"address\":" + replacement + "}");
        assertTrue(changed.at("/address/addressAddition").isNull());
        assertEquals("14", changed.at("/address/houseNumber").asString());
        assertFalse(db.queryForObject("SELECT validated_by_provider FROM user_account", Boolean.class));
        cleared = updateProfile(token, "{\"address\":null}");
        assertTrue(cleared.get("address").isNull());
        assertEquals("Alex", cleared.get("displayName").asString());
    }

    @Test void invalidProfileChangesAreAtomic() throws Exception {
        deliver();
        call(verify(code), 204);
        String token = login();
        var before = updateProfile(token, CONTACT);
        List<String> cases = List.of("displayName", "displayName", "phoneNumber", "address.countryCode",
                "address.street", "address.houseNumber", "address.postalCode", "address.city", "address.countryCode");
        for (int i = 0; i < cases.size(); i++) {
            var patch = (ObjectNode) JsonInput.JSON.readTree(CONTACT);
            patch.put("displayName", "Unzulässig");
            switch (i) {
                case 0 -> patch.putNull("displayName");
                case 1 -> patch.put("displayName", " ");
                case 2 -> patch.put("phoneNumber", "abc");
                case 3 -> ((ObjectNode) patch.get("address")).put("countryCode", "XX");
                default -> ((ObjectNode) patch.get("address")).remove(cases.get(i).substring(8));
            }
            var error = profileCall(patch(PROFILE).header("Authorization", token).content(patch.toString()), 400);
            assertEquals(JsonInput.JSON.valueToTree(Map.of("code","INVALID","fields", List.of(cases.get(i)))), error);
            assertEquals(before, readProfile(token));
        }
    }

    @Test void wrongTypesAndInvalidTextLeaveProfileIntact() throws Exception {
        deliver();
        call(verify(code), 204);
        String token = login();
        var before = updateProfile(token, CONTACT);
        for (String invalid : List.of("{\"address\":[]}", "{\"address\":{\"postalCode\":1067}}",
                "{\"firstName\":42}", "{\"lastName\":\"A\\u0000B\"}", "{\"displayName\":\"A\",\"displayName\":\"B\"}")) {
            profileCall(patch(PROFILE).header("Authorization", token).content(invalid), 400);
            assertEquals(before, readProfile(token));
        }
        assertEquals(before, updateProfile(token, "{}"));
    }

    @Test void profileIsBoundToSessionOwner() throws Exception {
        deliver();
        call(verify(code), 204);
        String token = login();
        UUID other = registration.register(new Registration.Request("Bea", "bea@example.invalid", PASS, true,
                null, null, null, null, null, null, null));
        db.update("UPDATE user_account SET email_verified=TRUE WHERE id=?", other);
        db.update("UPDATE user_credentials SET status='ACTIVE' WHERE user_id=?", other);
        String second = "Bearer " + JsonInput.JSON.readTree(call(nativeLogin().content(LOGIN.replace(EMAIL,"bea@example.invalid")),
                200).getContentAsString()).get("token").asString();
        var alex = updateProfile(token, CONTACT);
        var bea = readProfile(second);
        assertEquals("Bea", bea.get("displayName").asString());
        assertTrue(bea.get("address").isNull());
        for (String field : List.of("id","accountId","email","password","roles","membership","phoneType",
                "phoneVerified","emailVerified","validatedByProvider","other")) {
            var patch = JsonInput.JSON.createObjectNode().put("displayName", "Fremd").put(field, other.toString());
            profileCall(patch(PROFILE).header("Authorization", token).content(patch.toString()), 400);
        }
        profileCall(patch(PROFILE).header("Authorization", token)
                .content("{\"displayName\":\"Fremd\",\"address\":{\"unknown\":true}}"),400);
        assertEquals(alex, readProfile(token));
        assertEquals(bea, readProfile(second));
    }

    @Test void simultaneousSessionsKeepUnrelatedChanges() throws Exception {
        deliver();
        call(verify(code), 204);
        String first = login(), second = login();
        try (var pool = Executors.newFixedThreadPool(2)) {
            var barrier = new CyclicBarrier(2);
            var rename = pool.submit(() -> {
                barrier.await(5, TimeUnit.SECONDS);
                return call(patch(PROFILE).header("Authorization", first).content("{\"displayName\":\"Alex\"}"), 200);
            });
            var phone = pool.submit(() -> {
                barrier.await(5, TimeUnit.SECONDS);
                return call(patch(PROFILE).header("Authorization", second).content("{\"phoneNumber\":\"+493511234\"}"), 200);
            });
            rename.get();
            phone.get();
        }
        var fresh = readProfile(first);
        assertEquals("Alex", fresh.get("displayName").asString());
        assertEquals("+493511234", fresh.get("phoneNumber").asString());
    }

    @Test void profileRollbackOnFailedSessionRefresh() throws Exception {
        deliver();
        call(verify(code), 204);
        String token = login();
        var before = readProfile(token);
        clock.seconds = 1;
        db.execute("ALTER TABLE account_session ADD CONSTRAINT test_refresh CHECK (touched=created)");
        try {
            call(patch(PROFILE).header("Authorization", token).content(CONTACT), 503);
        } finally {
            db.execute("ALTER TABLE account_session DROP CONSTRAINT test_refresh");
        }
        assertEquals(before, readProfile(token));
    }

    @Test void profileTransportsAndExpiry() throws Exception {
        deliver();
        call(verify(code), 204);
        String token = login();
        var web = call(post(SESSION).content(LOGIN).header("Origin",ORIGIN).header("X-Client","web"),200);
        var cookie = web.getCookie("sp_session");
        assertEquals("/api/v1", cookie.getPath());
        profileCall(get(PROFILE),401);
        profileCall(patch(PROFILE).header("X-Client","android").content(CONTACT),401);
        profileCall(patch(PROFILE).header("Origin",ORIGIN).header("X-Client","web").content(CONTACT),401);
        profileCall(get(PROFILE).cookie(cookie).header("Origin","https://foreign.invalid"),403);
        profileCall(patch(PROFILE).cookie(cookie).header("Origin","https://foreign.invalid")
                .header("X-Client","web").content(CONTACT),403);
        profileCall(patch(PROFILE).cookie(cookie).content(CONTACT),403);
        profileCall(get(PROFILE).header("Authorization",token).header("Origin",ORIGIN),403);
        profileCall(patch(PROFILE).cookie(cookie).header("Authorization",token).content(CONTACT),400);
        assertEquals("Test", readProfile(token).get("displayName").asString());
        var updated = profileCall(patch(PROFILE).cookie(cookie).header("Origin",ORIGIN)
                .header("X-Client","web").content(CONTACT),200);
        assertEquals(updated, readProfile(token));
        var cleared = updateProfile(token, "{\"phoneNumber\":null}");
        assertEquals(cleared, profileCall(get(PROFILE).cookie(cookie),200));
        call(delete(SESSION).cookie(cookie).header("Origin",ORIGIN).header("X-Client","web"),204);
        profileCall(get(PROFILE).cookie(cookie),401);
        profileCall(patch(PROFILE).cookie(cookie).header("Origin",ORIGIN).header("X-Client","web").content(CONTACT),401);
        clock.seconds = 1799;
        profileCall(patch(PROFILE).header("Authorization",token).content("{\"phoneNumber\":\"x\"}"),400);
        clock.seconds++;
        profileCall(patch(PROFILE).header("Authorization",token).content(CONTACT),401);
        profileCall(get(PROFILE).header("Authorization",token),401);
        assertEquals(cleared, readProfile(login()));
    }
}
