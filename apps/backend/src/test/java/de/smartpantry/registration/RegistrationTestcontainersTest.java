package de.smartpantry.registration;

import de.smartpantry.PostgresFixture;
import org.junit.jupiter.api.Tag;
import org.testcontainers.junit.jupiter.Testcontainers;

@Tag("testcontainers")
@Testcontainers
class RegistrationTestcontainersTest extends RegistrationPostgresCases implements PostgresFixture {}
