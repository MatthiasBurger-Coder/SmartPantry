package de.smartpantry.registration;

import java.sql.Timestamp;

import org.springframework.dao.DataAccessException;
import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.transaction.TransactionException;
import org.springframework.transaction.support.TransactionTemplate;

import de.smartpantry.registration.RegistrationService.Account;
import de.smartpantry.registration.RegistrationService.UserCredentials;

record JdbcAccountStore(JdbcTemplate jdbc, TransactionTemplate tx, CodeIssuer codes) implements RegistrationService.AccountStore {
    @Override
    public void create(Account account, UserCredentials credentials) {
        try {
            tx.executeWithoutResult(transaction -> {
                insertAccount(account);
                int inserted = jdbc.update("""
                        INSERT INTO user_credentials (user_id, password_hash, must_change_password,
                            password_changed_at, status, failed_login_attempts, locked_until)
                        VALUES (?, ?, ?, ?, ?, ?, ?)
                        """, account.id(), credentials.passwordHash(), credentials.mustChangePassword(),
                        Timestamp.from(credentials.passwordChangedAt()), credentials.status().name(),
                        credentials.failedLoginAttempts(), credentials.lockedUntil());
                if (inserted != 1) throw new Registration.StorageFailure();
                codes.issue(account.id());
            });
        } catch (DataAccessException | TransactionException failure) {
            // PostgreSQL-Fehler können den Inhalt der betroffenen Zeile enthalten.
            throw new Registration.StorageFailure();
        }
    }

    private void insertAccount(Account account) {
        var address = account.address();
        var now = Timestamp.from(account.acceptedAt());
        int inserted = jdbc.update("""
                INSERT INTO user_account (id, display_name, email, first_name, last_name, locale, timezone,
                    phone_number, phone_type, street, house_number, postal_code, city, country_code,
                    address_addition, terms_accepted_at, terms_version, created_at, updated_at)
                VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
                ON CONFLICT (email) DO NOTHING
                """, account.id(), account.displayName(), account.email(), account.firstName(), account.lastName(),
                account.locale(), account.timezone(), account.phoneNumber(),
                account.phoneType() == null ? null : account.phoneType().name(),
                address == null ? null : address.street(), address == null ? null : address.houseNumber(),
                address == null ? null : address.postalCode(), address == null ? null : address.city(),
                address == null ? null : address.countryCode(), address == null ? null : address.addressAddition(),
                now, account.termsVersion(), now, now);
        if (inserted == 0) throw new Registration.EmailConflict();
    }
}
