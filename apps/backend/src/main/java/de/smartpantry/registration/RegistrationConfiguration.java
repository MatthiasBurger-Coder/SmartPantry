package de.smartpantry.registration;

import java.time.Clock;
import java.util.Set;

import org.springframework.beans.factory.annotation.Value;
import org.springframework.context.annotation.Bean;
import org.springframework.context.annotation.Configuration;
import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.security.crypto.argon2.Argon2PasswordEncoder;
import org.springframework.transaction.support.TransactionTemplate;

@Configuration(proxyBeanMethods = false)
class RegistrationConfiguration {
    @Bean
    Clock registrationClock() {
        return Clock.systemUTC();
    }

    @Bean
    Registration registration(Clock clock, @Value("${smartpantry.terms-version:}") String termsVersion,
                              @Value("${smartpantry.supported-locales:de-DE}") Set<String> supportedLocales,
                              JdbcTemplate jdbc, TransactionTemplate tx) {
        var encoder = new Argon2PasswordEncoder(16, 32, 1, 19456, 2);
        return new RegistrationService(clock, () -> termsVersion, supportedLocales,
                encoder::encode, new JdbcAccountStore(jdbc, tx));
    }
}
