package de.smartpantry.http;

import de.smartpantry.registration.Profile;
import de.smartpantry.registration.Registration.Address;
import jakarta.servlet.http.HttpServletRequest;
import java.sql.Timestamp;
import java.time.Instant;
import java.util.*;
import org.springframework.http.ResponseEntity;
import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.stereotype.Component;
import tools.jackson.databind.JsonNode;

@Component
final class Profiles {
    private static final Set<String> WRITABLE = Set.of("displayName", "firstName", "lastName", "phoneNumber", "address");
    private static final Set<String> ADDRESS = Set.of("street", "houseNumber", "postalCode", "city", "countryCode", "addressAddition");
    private final JdbcTemplate db;

    Profiles(JdbcTemplate db) { this.db = db; }

    // Die Sitzung und bei PATCH die Kontozeile bleiben bis zum Commit gesperrt.
    ResponseEntity<?> handle(UUID owner, HttpServletRequest request, Instant now) {
        if (!request.getMethod().equals("PATCH")) return ResponseEntity.ok(load(owner, false));
        var body = JsonInput.read(request);
        if (!WRITABLE.containsAll(body.propertyNames())) return JsonInput.error(400);
        var current = load(owner, true);
        var errors = new LinkedHashSet<String>();
        var address = current.address();
        if (body.has("address")) {
            address = null;
            var input = body.get("address");
            if (input.isObject()) {
                if (!ADDRESS.containsAll(input.propertyNames())) return JsonInput.error(400);
                for (String key : input.propertyNames()) {
                    if (!textOrNull(input.get(key))) errors.add("address." + key);
                }
                if (errors.isEmpty()) address = JsonInput.JSON.treeToValue(input, Address.class);
            } else if (!input.isNull()) errors.add("address");
        }
        var result = new Profile(
                value(body, "displayName", current.displayName(), errors), current.email(),
                value(body, "firstName", current.firstName(), errors),
                value(body, "lastName", current.lastName(), errors),
                value(body, "phoneNumber", current.phoneNumber(), errors), address);
        errors.addAll(result.invalidFields());
        if (!errors.isEmpty()) return ResponseEntity.badRequest().body(Map.of("code", "INVALID", "fields", errors));
        if (!current.equals(result)) save(owner, current, result, now);
        return ResponseEntity.ok(result);
    }

    private static boolean textOrNull(JsonNode input) {
        return input.isNull() || (input.isString() && !input.asString().contains("\0"));
    }

    private static String value(JsonNode body, String key, String previous, Set<String> errors) {
        var input = body.get(key);
        if (input == null) return previous;
        if (!textOrNull(input)) errors.add(key);
        return input.isString() ? input.asString() : null;
    }

    private Profile load(UUID owner, boolean lock) {
        return db.queryForObject("""
                SELECT display_name,email,first_name,last_name,phone_number,street,house_number,
                       postal_code,city,country_code,address_addition FROM user_account WHERE id=?
                """ + (lock ? "FOR UPDATE" : ""), (row, index) -> new Profile(
                row.getString("display_name"), row.getString("email"), row.getString("first_name"),
                row.getString("last_name"), row.getString("phone_number"),
                row.getString("street") == null ? null : new Address(row.getString("street"),
                        row.getString("house_number"), row.getString("postal_code"), row.getString("city"),
                        row.getString("country_code"), row.getString("address_addition"))), owner);
    }

    private void save(UUID owner, Profile previous, Profile result, Instant now) {
        Address address = result.address();
        db.update("""
                UPDATE user_account SET display_name=?,first_name=?,last_name=?,phone_number=?,
                    street=?,house_number=?,postal_code=?,city=?,country_code=?,address_addition=?,
                    phone_verified=CASE WHEN ? THEN phone_verified ELSE FALSE END,
                    validated_by_provider=CASE WHEN ? THEN validated_by_provider ELSE FALSE END,
                    updated_at=? WHERE id=?
                """, result.displayName(), result.firstName(), result.lastName(), result.phoneNumber(),
                address == null ? null : address.street(), address == null ? null : address.houseNumber(),
                address == null ? null : address.postalCode(), address == null ? null : address.city(),
                address == null ? null : address.countryCode(), address == null ? null : address.addressAddition(),
                Objects.equals(previous.phoneNumber(), result.phoneNumber()), Objects.equals(previous.address(), address),
                Timestamp.from(now), owner);
    }
}
