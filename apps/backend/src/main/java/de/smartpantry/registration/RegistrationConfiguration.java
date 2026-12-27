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
    AccountPolicy policy(@Value("${smartpantry.code-lifetime:900}") int lifetime,
                         @Value("${smartpantry.code-cooldown:60}") int cooldown,
                         @Value("${smartpantry.code-attempts:5}") int attempts,
                         @Value("${smartpantry.session-idle:1800}") int idle,
                         @Value("${smartpantry.session-absolute:86400}") int absolute) {
        return new AccountPolicy(lifetime, cooldown, attempts, idle, absolute);
    }

    @Bean
    Clock registrationClock() {
        return Clock.systemUTC();
    }

    @Bean
    Registration registration(Clock clock, @Value("${smartpantry.terms-version:}") String termsVersion,
                              @Value("${smartpantry.supported-locales:de-DE}") Set<String> supportedLocales,
                              JdbcTemplate jdbc, TransactionTemplate tx, CodeIssuer codes) {
        var encoder = new Argon2PasswordEncoder(16, 32, 1, 19456, 2);
        return new RegistrationService(clock, () -> termsVersion, supportedLocales,
                encoder::encode, new JdbcAccountStore(jdbc, tx, codes));
    }
}
