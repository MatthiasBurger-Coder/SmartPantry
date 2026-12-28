package de.smartpantry.shopping;

import java.math.BigDecimal;
import java.util.UUID;
import org.junit.jupiter.api.Test;

import static org.junit.jupiter.api.Assertions.*;

class PrivateListItemTest {
    private final UUID id = UUID.randomUUID();

    @Test void acceptsDecimalQuantitiesAndNormalizesText() {
        var item = new PrivateListItem(id, " Kaffee ", new BigDecimal("0.0010"), " kg ", "   ");
        assertEquals("Kaffee", item.name());
        assertEquals("kg", item.unit());
        assertNull(item.privateNote());
        var max = new BigDecimal("999999999.999");
        assertDoesNotThrow(() -> new PrivateListItem(id, "🍎".repeat(120), max, "x".repeat(32), "y".repeat(1000)));
    }

    @Test void rejectsInvalidQuantitiesAndText() {
        for (String value : new String[]{"0", "-1", "0.0001", "1000000000"})
            assertThrows(IllegalArgumentException.class, () -> new PrivateListItem(id, "Kaffee", new BigDecimal(value), "kg", null));
        for (String name : new String[]{null, " ", "\u00a0", "\ufeff", "Kaf\0fee", "🍎".repeat(121), " " + "x".repeat(120)})
            assertThrows(IllegalArgumentException.class, () -> new PrivateListItem(id, name, BigDecimal.ONE, "kg", null));
        assertThrows(IllegalArgumentException.class, () -> new PrivateListItem(id, "Kaffee", BigDecimal.ONE, " ", null));
        assertThrows(IllegalArgumentException.class, () -> new PrivateListItem(id, "Kaffee", BigDecimal.ONE, "kg", "x".repeat(1001)));
    }
}
