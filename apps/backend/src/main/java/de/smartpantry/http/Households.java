package de.smartpantry.http;

import de.smartpantry.household.Household;
import de.smartpantry.household.JdbcHouseholds;
import jakarta.servlet.http.HttpServletRequest;
import jakarta.servlet.http.HttpServletResponse;
import java.util.Map;
import org.springframework.http.ResponseEntity;
import org.springframework.web.bind.annotation.GetMapping;
import org.springframework.web.bind.annotation.PostMapping;
import org.springframework.web.bind.annotation.RequestMapping;
import org.springframework.web.bind.annotation.RestController;

@RestController
@RequestMapping("/api/v1/me/household")
class Households {
    private final Sessions sessions;
    private final JdbcHouseholds store;

    Households(Sessions sessions, JdbcHouseholds store) {
        this.sessions = sessions;
        this.store = store;
    }

    @GetMapping
    ResponseEntity<?> current(HttpServletRequest request, HttpServletResponse response) {
        return sessions.authenticated(request, response, (owner, now) -> store.current(owner)
                .map(ResponseEntity::ok).orElseGet(() -> ResponseEntity.noContent().build()));
    }

    @PostMapping
    ResponseEntity<?> create(HttpServletRequest request, HttpServletResponse response) {
        return sessions.authenticated(request, response, (owner, now) -> {
            var key = JsonInput.idempotencyKey(request);
            var body = JsonInput.read(request);
            if (body.size() != 1 || !body.path("name").isString()) return JsonInput.error(400);
            var name = Household.validName(body.get("name").asString());
            if (name.isEmpty()) return JsonInput.error(400);
            var result = store.create(owner, key, name.get());
            return switch (result.outcome()) {
                case CREATED -> ResponseEntity.status(201).body(result.household().orElseThrow());
                case REPLAY -> ResponseEntity.ok(result.household().orElseThrow());
                case ALREADY_IN_HOUSEHOLD, KEY_REUSED, HOUSEHOLD_CLOSED ->
                        ResponseEntity.status(409).body(Map.of("code", result.outcome().name()));
            };
        });
    }
}
