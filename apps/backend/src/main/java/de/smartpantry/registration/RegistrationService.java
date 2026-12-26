package de.smartpantry.registration;

import java.time.Clock;
import java.time.Instant;
import java.util.Set;
import java.util.UUID;
import java.util.function.Supplier;

final class RegistrationService implements Registration {
    interface PasswordHasher { String hash(String password); }
    interface AccountStore { void create(Account account, UserCredentials credentials); }

    enum PhoneType { MOBILE, LANDLINE }
    enum Status { PENDING_VERIFICATION, ACTIVE, LOCKED, DISABLED }

    record Account(UUID id, String displayName, String email, String firstName, String lastName,
                   String locale, String timezone, String phoneNumber, PhoneType phoneType,
                   Address address, Instant acceptedAt, String termsVersion) {}

    record UserCredentials(String passwordHash, boolean mustChangePassword, Instant passwordChangedAt,
                           Status status, int failedLoginAttempts, Instant lockedUntil) {
        @Override public String toString() { return "UserCredentials[redacted]"; }
    }

    private final Clock clock;
    private final Supplier<String> termsVersion;
    private final RegistrationValidation validation;
    private final PasswordHasher hasher;
    private final AccountStore store;

    RegistrationService(Clock clock, Supplier<String> termsVersion, Set<String> supportedLocales,
                        PasswordHasher hasher, AccountStore store) {
        this.clock = clock;
        this.termsVersion = termsVersion;
        this.validation = new RegistrationValidation(supportedLocales);
        this.hasher = hasher;
        this.store = store;
    }

    @Override
    public UUID register(Request request) {
        validation.validate(request);
        String email = RegistrationValidation.canonicalEmail(request.email());
        PhoneType phoneType = RegistrationValidation.phone(request.phoneNumber(), request.phoneType());
        String version = termsVersion.get();
        if (RegistrationValidation.blank(version)) throw new TermsUnavailable();

        Instant now = clock.instant();
        var account = new Account(UUID.randomUUID(), request.displayName(), email,
                request.firstName(), request.lastName(), request.locale(), request.timezone(),
                request.phoneNumber(), phoneType, request.address(), now, version);
        var credentials = new UserCredentials(hasher.hash(request.password()), false, now,
                Status.PENDING_VERIFICATION, 0, null);
        store.create(account, credentials);
        return account.id();
    }
}
