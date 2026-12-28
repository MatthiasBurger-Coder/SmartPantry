package de.smartpantry.shopping;

import java.math.BigDecimal;
import java.util.UUID;

public record PrivateListItem(UUID id, String name, BigDecimal quantity, String unit, String privateNote) {
    private static final BigDecimal MAX_QUANTITY = new BigDecimal("999999999.999");

    public PrivateListItem {
        name = validName(name);
        unit = text(unit, 32, true);
        privateNote = text(privateNote, 1000, false);
        if (!validQuantity(quantity)) {
            throw new IllegalArgumentException("quantity");
        }
    }

    public static boolean validQuantity(BigDecimal value) {
        return value != null && value.signum() > 0 && value.compareTo(MAX_QUANTITY) <= 0
                && value.stripTrailingZeros().scale() <= 3;
    }

    public static String validName(String value) { return text(value, 120, true); }

    private static String text(String value, int maxLength, boolean required) {
        if (value != null && (value.indexOf('\0') >= 0 || value.codePointCount(0, value.length()) > maxLength))
            throw new IllegalArgumentException("text");
        if (value != null && value.codePoints().anyMatch(c ->
                !Character.isWhitespace(c) && !Character.isSpaceChar(c) && c != 0xfeff)) return value.strip();
        if (required) throw new IllegalArgumentException("text");
        return null;
    }
}
