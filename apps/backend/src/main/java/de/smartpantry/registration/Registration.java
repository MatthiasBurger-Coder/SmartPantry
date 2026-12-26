package de.smartpantry.registration;

import java.util.UUID;

public interface Registration {
    UUID register(Request request);

    record Request(String displayName, String email, String password, Boolean termsAccepted,
                   String firstName, String lastName, String locale, String timezone,
                   String phoneNumber, String phoneType, Address address) {
        @Override public String toString() { return "Registration.Request[redacted]"; }
    }

    record Address(String street, String houseNumber, String postalCode, String city,
                   String countryCode, String addressAddition) {}

    class InvalidInput extends IllegalArgumentException {}
    class TermsUnavailable extends IllegalStateException {}
    class EmailConflict extends RuntimeException {}
    class StorageFailure extends RuntimeException {}
}
