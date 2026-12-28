package de.smartpantry.http;

import de.smartpantry.PostgresFixture;
import org.junit.jupiter.api.Tag;
import org.testcontainers.junit.jupiter.Testcontainers;

@Tag("testcontainers")
@Testcontainers
class AccountTestcontainersTest extends HouseholdWorkflowCases implements PostgresFixture {}
