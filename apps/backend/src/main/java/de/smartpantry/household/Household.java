package de.smartpantry.household;

import java.util.Optional;
import java.util.UUID;

public record Household(UUID id, String name, Role role) {
    public enum Role { ADMIN, MEMBER }

    public static Optional<String> validName(String input) {
        String name = input.strip();
        if (name.codePoints().allMatch(c -> Character.isWhitespace(c) || Character.isSpaceChar(c) || c == 0xfeff)
                || input.codePointCount(0, input.length()) > 120
                || input.codePoints().anyMatch(Character::isISOControl)) return Optional.empty();
        return Optional.of(name);
    }
}
