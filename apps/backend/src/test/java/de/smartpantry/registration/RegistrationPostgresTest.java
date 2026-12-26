package de.smartpantry.registration;

import java.time.Clock;
import java.time.Instant;
import java.time.ZoneOffset;
import java.util.Set;
import java.util.stream.Stream;
import java.util.UUID;
import java.util.concurrent.CyclicBarrier;
import java.util.concurrent.Executors;
import java.util.concurrent.TimeUnit;

import de.smartpantry.registration.Registration.Address;
import de.smartpantry.registration.Registration.Request;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Tag;
import org.junit.jupiter.params.ParameterizedTest;
import org.junit.jupiter.params.provider.Arguments;
import org.junit.jupiter.params.provider.MethodSource;
import org.junit.jupiter.api.Test;
import org.junit.jupiter.api.extension.ExtendWith;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.boot.test.context.SpringBootTest;
import org.springframework.boot.test.context.TestConfiguration;
import org.springframework.boot.test.system.CapturedOutput;
import org.springframework.boot.test.system.OutputCaptureExtension;
import org.springframework.context.annotation.Bean;
import org.springframework.context.annotation.Primary;
import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.security.crypto.argon2.Argon2PasswordEncoder;
import org.springframework.transaction.support.TransactionTemplate;

import static org.junit.jupiter.api.Assertions.*;

@Tag("postgres")
@ExtendWith(OutputCaptureExtension.class)
@SpringBootTest(properties = {
        "spring.datasource.url=jdbc:postgresql://postgres:5432/registration_test",
        "spring.datasource.username=postgres", "spring.datasource.password=registration_test",
        "smartpantry.terms-version=1.2", "smartpantry.supported-locales=de-DE,en-US"
})
class RegistrationPostgresTest {
    private static final Instant NOW = Instant.parse("2026-12-26T12:00:00Z");
    private static final String PASSWORD = "synthetic-only-123!";

    @TestConfiguration
    static class FixedTime {
        @Bean @Primary
        Clock fixedClock() { return Clock.fixed(NOW, ZoneOffset.UTC); }
    }

    @Autowired Registration registration;
    @Autowired JdbcTemplate jdbc;
    @Autowired TransactionTemplate tx;

    @BeforeEach
    void reset() {
        assertEquals("registration_test", jdbc.queryForObject("SELECT current_database()", String.class));
        jdbc.execute("TRUNCATE user_credentials, user_account");
    }

    private Request minimal(String email) {
        return new Request("Alex", email, PASSWORD, true, null, null, null, null, null, null, null);
    }

    private Request complete(String email, String house) {
        return new Request("Alex", email, PASSWORD, true, "Alex", "Test", "de-DE", "Europe/Berlin",
                "+491701234567", "MOBILE", new Address("Testweg", house, "01067", "Dresden", "DE", "Hof"));
    }

    private void assertCounts(int count) {
        assertEquals(count, jdbc.queryForObject("SELECT count(*) FROM user_account", Integer.class));
        assertEquals(count, jdbc.queryForObject("SELECT count(*) FROM user_credentials", Integer.class));
        assertEquals(count, jdbc.queryForObject("""
                SELECT count(*) FROM user_account a JOIN user_credentials c ON a.id = c.user_id
                """, Integer.class));
    }

    @Test
    void registersPendingAccountWithSeparateCredentials(CapturedOutput output) {
        var request = minimal(" Alex@Example.ORG ");
        UUID id = registration.register(request);
        assertCounts(1);
        var account = jdbc.queryForMap("SELECT * FROM user_account WHERE id = ?", id);
        assertEquals("Alex", account.get("display_name"));
        assertEquals("alex@example.org", account.get("email"));
        assertEquals("1.2", account.get("terms_version"));
        assertEquals(false, account.get("email_verified"));
        assertEquals(false, account.get("phone_verified"));
        for (String field : Set.of("pending_email", "last_login_at", "validated_by_provider", "street")) {
            assertNull(account.get(field));
        }
        var credentials = jdbc.queryForMap("SELECT * FROM user_credentials WHERE user_id = ?", id);
        assertEquals("PENDING_VERIFICATION", credentials.get("status"));
        assertEquals(false, credentials.get("must_change_password"));
        assertEquals(0, credentials.get("failed_login_attempts"));
        assertNull(credentials.get("locked_until"));
        assertEquals(7, credentials.size());
        for (String key : credentials.keySet()) assertFalse(account.containsKey(key));
        jdbc.queryForObject("""
                SELECT * FROM user_account JOIN user_credentials ON id = user_id
                """, (row, index) -> {
            for (String field : Set.of("terms_accepted_at", "created_at", "updated_at", "password_changed_at")) {
                assertEquals(NOW, row.getTimestamp(field).toInstant());
            }
            return true;
        });
        String hash = (String) credentials.get("password_hash");
        assertTrue(hash.startsWith("$argon2id$"));
        assertTrue(new Argon2PasswordEncoder(16, 32, 1, 19456, 2).matches(PASSWORD, hash));
        assertFalse((account.toString() + credentials).contains(PASSWORD));
        assertFalse(account.toString().contains(hash));
        assertFalse(request.toString().contains(PASSWORD));
        assertFalse(output.getAll().contains(PASSWORD));
        assertFalse(output.getAll().contains(hash));
    }

    @Test
    void documentsCredentialsOwnershipInPostgres() {
        registration.register(minimal("owner@example.org"));
        var comment = jdbc.queryForObject("SELECT obj_description('user_credentials'::regclass, 'pg_class')", String.class);
        assertNotNull(comment);
        assertTrue(comment.contains("UserCredentials"));
        for (String column : Set.of("password_hash", "must_change_password", "password_changed_at",
                "status", "failed_login_attempts", "locked_until")) {
            assertEquals("user_credentials", jdbc.queryForObject("""
                    SELECT table_name FROM information_schema.columns WHERE table_schema = current_schema()
                    AND table_name IN ('user_account', 'user_credentials') AND column_name = ?
                    """, String.class, column));
            assertTrue(comment.contains("(" + column + ")"));
        }
        assertEquals("PENDING_VERIFICATION", jdbc.queryForObject("SELECT status FROM user_credentials", String.class));
    }

    static Stream<Arguments> boundaryInputs() {
        return Stream.of(
                Arguments.of(RegistrationServiceTest.MAX_EMAIL, " " + "x".repeat(12) + "😁 ", null, null, null, null),
                Arguments.of("alex+tag@xn--bcher-kva.example", "😁".repeat(256), "de-DE", null, "+12", "MOBILE"),
                Arguments.of("a@example.org", PASSWORD, null, "Europe/Berlin", "+123456789012345", "LANDLINE"),
                Arguments.of("a@example.org", PASSWORD, "de-DE", "UTC", null, null),
                Arguments.of("a@example.org", PASSWORD, "en-US", null, null, null));
    }

    @ParameterizedTest(name = "boundary {index}")
    @MethodSource("boundaryInputs")
    void roundTripsUnchanged(String email, String password, String locale, String zone, String number, String type) {
        UUID id = registration.register(new Request("Alex", email, password, true, null, null,
                locale, zone, number, type, null));
        var row = jdbc.queryForMap("""
                SELECT * FROM user_account JOIN user_credentials ON id = user_id WHERE id = ?
                """, id);
        assertEquals(email, row.get("email"));
        assertEquals(locale, row.get("locale"));
        assertEquals(zone, row.get("timezone"));
        assertEquals(number, row.get("phone_number"));
        assertEquals(type, row.get("phone_type"));
        assertEquals("PENDING_VERIFICATION", row.get("status"));
        assertTrue(new Argon2PasswordEncoder(16, 32, 1, 19456, 2).matches(password, (String) row.get("password_hash")));
    }

    @Test
    void preservesProfilePhoneAndAddress() {
        for (String house : Set.of("12a", "4-6")) {
            UUID id = registration.register(complete("Alex" + house + "@xn--bcher-kva.example", house));
            var account = jdbc.queryForMap("SELECT * FROM user_account WHERE id = ?", id);
            assertEquals("alex" + house + "@xn--bcher-kva.example", account.get("email"));
            assertEquals("Alex", account.get("first_name"));
            assertEquals("Test", account.get("last_name"));
            assertEquals("de-DE", account.get("locale"));
            assertEquals("Europe/Berlin", account.get("timezone"));
            assertEquals("+491701234567", account.get("phone_number"));
            assertEquals("MOBILE", account.get("phone_type"));
            assertEquals("Testweg", account.get("street"));
            assertEquals(house, account.get("house_number"));
            assertEquals("01067", account.get("postal_code"));
            assertEquals("Dresden", account.get("city"));
            assertEquals("DE", account.get("country_code"));
            assertEquals("Hof", account.get("address_addition"));
        }
    }

    @Test
    void duplicateLeavesOriginalUntouched() {
        UUID id = registration.register(minimal("alex@example.org"));
        for (String email : Set.of("alex@example.org", "Alex@Example.org")) {
            assertThrows(Registration.EmailConflict.class, () -> registration.register(complete(email, "1")));
        }
        assertCounts(1);
        assertNull(jdbc.queryForObject("SELECT street FROM user_account WHERE id = ?", String.class, id));
    }

    @Test
    void concurrentRequestsHaveOneWinner() throws Exception {
        var start = new CyclicBarrier(2);
        try (var pool = Executors.newFixedThreadPool(2)) {
            var first = pool.submit(() -> attempt(start, "alex@example.org"));
            var second = pool.submit(() -> attempt(start, "Alex@Example.org"));
            assertNotEquals(first.get(15, TimeUnit.SECONDS), second.get(15, TimeUnit.SECONDS));
        }
        assertCounts(1);
        assertEquals("alex@example.org", jdbc.queryForObject("SELECT email FROM user_account", String.class));
    }

    private boolean attempt(CyclicBarrier start, String email) {
        try {
            return tx.execute(transaction -> {
                try {
                    start.await(5, TimeUnit.SECONDS);
                } catch (Exception failure) {
                    throw new AssertionError(failure);
                }
                return registration.register(minimal(email)) != null;
            });
        } catch (Registration.EmailConflict conflict) {
            return false;
        }
    }

    @Test
    void unrelatedUniqueViolationRollsBackEntireRegistration(CapturedOutput output) {
        UUID existing = registration.register(minimal("existing@example.org"));
        jdbc.execute("ALTER TABLE user_credentials ADD CONSTRAINT test_unique_status UNIQUE (status)");
        try {
            assertThrows(Registration.StorageFailure.class,
                    () -> registration.register(complete("alex@example.org", "12a")));
            assertCounts(1);
            assertEquals(existing, jdbc.queryForObject("SELECT id FROM user_account", UUID.class));
            assertFalse(output.getAll().contains("$argon2id$"));
            assertFalse(output.getAll().contains(PASSWORD));
        } finally {
            jdbc.execute("ALTER TABLE user_credentials DROP CONSTRAINT test_unique_status");
        }
    }
}
