package de.smartpantry.http;

import java.security.SecureRandom;
import java.util.Base64;

final class OpaqueTokens {
    private static final SecureRandom RANDOM = new SecureRandom();

    static String issue() {
        byte[] bytes = new byte[32];
        RANDOM.nextBytes(bytes);
        return Base64.getUrlEncoder().withoutPadding().encodeToString(bytes);
    }

    private OpaqueTokens() {}
}
