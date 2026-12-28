package de.smartpantry.shopping;

import java.math.BigDecimal;
import java.util.UUID;

public record PrivateListItem(UUID id, String name, BigDecimal quantity, String unit, String privateNote) {
    private static final BigDecimal MAX_QUANTITY = new BigDecimal("999999999.999");

    public PrivateListItem {
        name = text(name, 120, true);
        unit = text(unit, 32, true);
        privateNote = text(privateNote, 1000, false);
        if (quantity == null || quantity.signum() <= 0 || quantity.compareTo(MAX_QUANTITY) > 0
                || quantity.stripTrailingZeros().scale() > 3) {
            throw new IllegalArgumentException("quantity");
        }
    }

    private static String text(String value, int maxLength, boolean required) {
        if (value != null && (value.indexOf('\0') >= 0 || value.codePointCount(0, value.length()) > maxLength))
            throw new IllegalArgumentException("text");
        if (value != null && value.codePoints().anyMatch(c ->
                !Character.isWhitespace(c) && !Character.isSpaceChar(c) && c != 0xfeff)) return value.strip();
        if (required) throw new IllegalArgumentException("text");
        return null;
    }
}
