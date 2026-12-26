package de.smartpantry.registration;

import java.net.IDN;
import java.time.ZoneId;
import java.util.Locale;
import java.util.Set;
import java.util.regex.Pattern;

import de.smartpantry.registration.Registration.InvalidInput;
import de.smartpantry.registration.Registration.Request;
import de.smartpantry.registration.RegistrationService.PhoneType;

final class RegistrationValidation {
    private static final String ATOM = "[a-zA-Z0-9!#$%&'*+/=?^_`{|}~-]+";
    private static final String LABEL = "[a-zA-Z0-9](?:[a-zA-Z0-9-]{0,61}[a-zA-Z0-9])?";
    private static final Pattern MAILBOX = Pattern.compile(ATOM + "(?:\\." + ATOM + ")*@" + LABEL + "(?:\\." + LABEL + ")+");
    private static final Pattern BLANK = Pattern.compile("\\p{IsWhite_Space}*");
    private static final Set<String> ZONES = ZoneId.getAvailableZoneIds();
    private final Set<String> supportedLocales;

    RegistrationValidation(Set<String> supportedLocales) {
        this.supportedLocales = Set.copyOf(supportedLocales);
        // Builder prüft das vollständige Tag. Der Vergleich bleibt exakt, auch bei Großschreibung.
        for (String tag : supportedLocales) new Locale.Builder().setLanguageTag(tag).build();
    }

    void validate(Request request) {
        if (request == null || blank(request.displayName()) || !Boolean.TRUE.equals(request.termsAccepted())) {
            throw new InvalidInput();
        }
        var password = request.password();
        if (password == null) throw new InvalidInput();
        long length = password.codePoints().limit(257).count();
        if (length < 15 || length > 256 || blank(password)) throw new InvalidInput();

        if (request.locale() != null && !supportedLocales.contains(request.locale())) throw new InvalidInput();
        if (request.timezone() != null && !ZONES.contains(request.timezone())) throw new InvalidInput();

        var address = request.address();
        if (address != null && (blank(address.street()) || blank(address.houseNumber())
                || blank(address.postalCode()) || blank(address.city()) || blank(address.countryCode())
                || !Locale.getISOCountries(Locale.IsoCountryCode.PART1_ALPHA2).contains(address.countryCode()))) {
            throw new InvalidInput();
        }
    }

    static String canonicalEmail(String input) {
        if (input == null) throw new InvalidInput();
        String email = input.strip();
        if (email.length() > 254 || email.indexOf('@') > 64 || !MAILBOX.matcher(email).matches()) {
            throw new InvalidInput();
        }
        email = email.toLowerCase(Locale.ROOT);
        String domain = email.substring(email.indexOf('@') + 1);
        if (domain.substring(domain.lastIndexOf('.') + 1).matches("[0-9]+")) throw new InvalidInput();
        for (String label : domain.split("\\.")) {
            // Bei einem nicht dekodierbaren A-Label liefert toUnicode den Originalwert.
            if (label.startsWith("xn--") && IDN.toUnicode(label).equals(label)) throw new InvalidInput();
        }
        return email;
    }

    static PhoneType phone(String number, String type) {
        if (number == null && type == null) return null;
        if (number == null || !number.matches("\\+[1-9][0-9]{1,14}")) throw new InvalidInput();
        return switch (type) {
            case "MOBILE", "LANDLINE" -> PhoneType.valueOf(type);
            case null, default -> throw new InvalidInput();
        };
    }

    static boolean blank(String value) {
        return value == null || BLANK.matcher(value).matches();
    }
}
