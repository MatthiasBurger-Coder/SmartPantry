package de.smartpantry.household;

import java.util.List;
import java.util.Optional;
import org.junit.jupiter.api.Test;
import static org.junit.jupiter.api.Assertions.*;

class HouseholdTest {
    @Test void acceptsNamesUpTo120UnicodeCodePoints() {
        String limit = "🏠".repeat(120);
        assertEquals(Optional.of(limit), Household.validName(limit));
        assertEquals(Optional.of("Zuhause"), Household.validName(" Zuhause "));
        for (String invalid : List.of("", "   ", "\u00a0", "\ufeff", "\tHaus", "Haus\u0080", limit + "a")) {
            assertTrue(Household.validName(invalid).isEmpty());
        }
    }
}
