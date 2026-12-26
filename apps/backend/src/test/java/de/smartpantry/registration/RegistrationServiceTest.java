package de.smartpantry.registration;

import java.time.Clock;
import java.util.Set;
import java.util.UUID;
import java.util.concurrent.atomic.AtomicReference;
import java.util.stream.Stream;

import de.smartpantry.registration.Registration.Address;
import de.smartpantry.registration.Registration.Request;
import org.junit.jupiter.api.Test;
import org.junit.jupiter.params.ParameterizedTest;
import org.junit.jupiter.params.provider.Arguments;
import org.junit.jupiter.params.provider.MethodSource;

import static org.junit.jupiter.api.Assertions.*;

class RegistrationServiceTest {
    private static final String PASSWORD = "synthetic-only-123!";
    private static final String EMAIL = "a@example.org";
    static final String MAX_EMAIL = "a".repeat(64) + "@" + ("b".repeat(63) + ".").repeat(2) + "c".repeat(61);

    private Registration service(String version) {
        return new RegistrationService(Clock.systemUTC(), () -> version, Set.of("de-DE"),
                password -> fail("Unexpected hashing"), (account, credentials) -> fail("Unexpected write"));
    }

    private void reject(Request request) {
        assertThrows(Registration.InvalidInput.class, () -> service("1.2").register(request));
    }

    private Request required(String name, String email, String password, Boolean accepted) {
        return new Request(name, email, password, accepted, null, null, null, null, null, null, null);
    }

    @Test
    void requiresDisplayNamePasswordAndExplicitConsent() {
        reject(null);
        for (String name : new String[]{null, "", "  "}) reject(required(name, "a@example.org", PASSWORD, true));
        reject(required("A", "a@example.org", null, true));
        reject(required("A", "a@example.org", "", true));
        reject(required("A", "a@example.org", PASSWORD, null));
        reject(required("A", "a@example.org", PASSWORD, false));
        assertThrows(NoSuchMethodException.class, () -> Request.class.getMethod("username"));
    }

    static Stream<String> invalidEmails() {
        return Stream.of(null, "", "invalid", "Alex <alex@example.org>",
                "alex(comment)@example.org", "ä@example.org", "a@bücher.example", "a..b@example.org",
                "a@-example.org", "a@example-.org", "a@exam_ple.org", "a@@example.org", "a@example..org",
                "a@[127.0.0.1]", "a@127.0.0.1", "a@[IPv6::1]", ".a@example.org", "a.@example.org",
                "a@localhost", "a@a.123", "a@a.org.", "a@xn--.org", "a@xn--a.org",
                MAX_EMAIL + "c", "a".repeat(65) + "@example.org", "a@" + "a".repeat(64) + ".org");
    }

    @ParameterizedTest
    @MethodSource("invalidEmails")
    void requiresBareAsciiMailbox(String email) {
        reject(required("Alex", email, PASSWORD, true));
    }

    @Test
    void failsClosedWithoutTermsVersion() {
        for (String version : new String[]{null, "", " "}) {
            assertThrows(Registration.TermsUnavailable.class,
                    () -> service(version).register(required("A", "a@example.org", PASSWORD, true)));
        }
    }

    @Test
    void checksEveryAddressComponentAndCountry() {
        for (var address : new Address[]{
                new Address(null, "1", "01067", "Dresden", "DE", null),
                new Address("Weg", " ", "01067", "Dresden", "DE", null),
                new Address("Weg", "1", "", "Dresden", "DE", null),
                new Address("Weg", "1", "01067", null, "DE", null),
                new Address("Weg", "1", "01067", "Dresden", null, null),
                new Address("Weg", "1", "01067", "Dresden", "DEU", null),
                new Address("Weg", "1", "01067", "Dresden", "ZZ", null)}) {
            reject(new Request("A", "a@example.org", PASSWORD, true, null, null, null, null, null, null, address));
        }
    }

    static Stream<Arguments> invalidProfile() {
        return Stream.of(
                Stream.of("de", "de-de", "en-US", "de-AT", "de_DE", "de-DE-!", "", " ")
                        .map(locale -> Arguments.of(locale, null, null, null)),
                Stream.of("Mars/Olympus", "+02:00", "", " ")
                        .map(zone -> Arguments.of(null, zone, null, null)),
                Stream.of(null, "", " ", "4930", "abc", "+0", "+01", "+1", "+49 30", "+1234567890123456", "+1٢")
                        .map(number -> Arguments.of(null, null, number, "MOBILE")),
                Stream.of(null, "", " ", "OTHER")
                        .map(type -> Arguments.of(null, null, "+12", type))
        ).flatMap(stream -> stream);
    }

    @ParameterizedTest
    @MethodSource("invalidProfile")
    void rejectsInvalidProfileBeforeHashing(String locale, String zone, String number, String type) {
        reject(new Request("A", EMAIL, PASSWORD, true, null, null, locale, zone, number, type, null));
    }

    static Stream<String> invalidPasswords() {
        return Stream.of(" ".repeat(13) + "\t\u00A0", "a".repeat(13) + "😁", "😁".repeat(257));
    }

    @ParameterizedTest(name = "invalid password {index}")
    @MethodSource("invalidPasswords")
    void rejectsInvalidPasswordBeforeHashing(String password) {
        reject(required("A", EMAIL, password, true));
    }

    @Test
    void preservesValidInputAndReturnsOnlyAccountId() {
        var request = new Request("Alex", " Alex+Tag@xn--bcher-kva.example ", PASSWORD, true,
                null, null, "de-DE", "UTC", "+12", "MOBILE", null);
        var id = new AtomicReference<UUID>();
        var service = new RegistrationService(Clock.systemUTC(), () -> "1.2", Set.of("de-DE"),
                password -> {
                    assertEquals(PASSWORD, password);
                    return "synthetic-hash";
                },
                (account, credentials) -> {
                    assertEquals("alex+tag@xn--bcher-kva.example", account.email());
                    assertEquals("de-DE", account.locale());
                    assertEquals("UTC", account.timezone());
                    assertEquals("+12", account.phoneNumber());
                    assertEquals(RegistrationService.PhoneType.MOBILE, account.phoneType());
                    assertEquals("synthetic-hash", credentials.passwordHash());
                    assertFalse(credentials.toString().contains("synthetic-hash"));
                    assertEquals(RegistrationService.Status.PENDING_VERIFICATION, credentials.status());
                    assertTrue(id.compareAndSet(null, account.id()));
                });
        var result = service.register(request);
        assertNotNull(result);
        assertEquals(id.get(), result);
    }
}
