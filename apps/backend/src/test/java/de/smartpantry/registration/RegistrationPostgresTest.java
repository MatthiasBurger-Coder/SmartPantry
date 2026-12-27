package de.smartpantry.registration;

import org.junit.jupiter.api.Tag;
import org.springframework.test.context.TestPropertySource;

@Tag("postgres")
@TestPropertySource(properties = {
        "spring.datasource.url=jdbc:postgresql://postgres:5432/registration_test",
        "spring.datasource.username=postgres", "spring.datasource.password=registration_test"
})
class RegistrationPostgresTest extends RegistrationPostgresCases {}
