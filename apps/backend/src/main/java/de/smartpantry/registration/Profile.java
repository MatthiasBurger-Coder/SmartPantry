package de.smartpantry.registration;

import de.smartpantry.registration.Registration.Address;
import java.util.ArrayList;
import java.util.List;
import java.util.Locale;

public record Profile(String displayName, String email, String firstName, String lastName,
                      String phoneNumber, Address address) {
    public List<String> invalidFields() {
        var errors = new ArrayList<String>();
        if (RegistrationValidation.blank(displayName)) errors.add("displayName");
        if (phoneNumber != null && !RegistrationValidation.validNumber(phoneNumber)) errors.add("phoneNumber");
        errors.addAll(invalidAddressFields(address));
        return errors;
    }

    static List<String> invalidAddressFields(Address address) {
        var errors = new ArrayList<String>();
        if (address != null) {
            if (RegistrationValidation.blank(address.street())) errors.add("address.street");
            if (RegistrationValidation.blank(address.houseNumber())) errors.add("address.houseNumber");
            if (RegistrationValidation.blank(address.postalCode())) errors.add("address.postalCode");
            if (RegistrationValidation.blank(address.city())) errors.add("address.city");
            if (address.countryCode() == null ||
                    !Locale.getISOCountries(Locale.IsoCountryCode.PART1_ALPHA2).contains(address.countryCode()))
                errors.add("address.countryCode");
        }
        return errors;
    }

    @Override public String toString() { return "Profile[redacted]"; }
}
