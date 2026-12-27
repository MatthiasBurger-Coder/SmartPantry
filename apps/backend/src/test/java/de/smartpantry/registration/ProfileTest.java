package de.smartpantry.registration;

import java.util.List;
import org.junit.jupiter.api.Test;
import static org.junit.jupiter.api.Assertions.*;

class ProfileTest {
    @Test void fieldPathsOnly() {
        var address = new Registration.Address(null, " ", "", "\u00a0", "XX", null);
        var profile = new Profile(" ", "a@example.invalid", null, null, "abc", address);
        assertEquals(List.of("displayName", "phoneNumber", "address.street", "address.houseNumber",
                "address.postalCode", "address.city", "address.countryCode"), profile.invalidFields());
        assertFalse(profile.toString().contains("example.invalid"));
    }

    @Test void contactIsOptional() {
        assertTrue(new Profile("Alex", "a@example.invalid", null, null, null, null).invalidFields().isEmpty());
        var address = new Registration.Address("Testweg", "12a", "01067", "Dresden", "DE", null);
        assertTrue(new Profile("Alex", "a@example.invalid", "A", "B", "+493511234", address).invalidFields().isEmpty());
    }
}
