package de.smartpantry.http;

import de.smartpantry.shopping.PrivateListItem;
import jakarta.servlet.http.HttpServletRequest;
import jakarta.servlet.http.HttpServletResponse;
import java.sql.Timestamp;
import java.time.Instant;
import java.util.Map;
import java.util.Set;
import java.util.UUID;
import org.springframework.http.ResponseEntity;
import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.jdbc.core.RowMapper;
import org.springframework.web.bind.annotation.GetMapping;
import org.springframework.web.bind.annotation.PostMapping;
import org.springframework.web.bind.annotation.RequestMapping;
import org.springframework.web.bind.annotation.RestController;
import tools.jackson.databind.JsonNode;

@RestController
@RequestMapping("/api/v1/me/shopping-list/items")
final class PrivateShoppingList {
    private static final Set<String> FIELDS = Set.of("name", "quantity", "unit", "privateNote");
    private static final RowMapper<PrivateListItem> ITEM = (row, index) ->
            new PrivateListItem(row.getObject("id", UUID.class), row.getString("name"),
                    row.getBigDecimal("quantity"), row.getString("unit"), row.getString("private_note"));
    private final Sessions sessions;
    private final JdbcTemplate db;

    PrivateShoppingList(Sessions sessions, JdbcTemplate db) {
        this.sessions = sessions;
        this.db = db;
    }

    @GetMapping
    ResponseEntity<?> list(HttpServletRequest request, HttpServletResponse response) {
        return sessions.authenticated(request, response, (owner, now) -> ResponseEntity.ok(db.query("""
                SELECT id, name, quantity, unit, private_note FROM private_list_item
                WHERE owner_id = ? ORDER BY created_at, id
                """, ITEM, owner)));
    }

    @PostMapping
    ResponseEntity<?> add(HttpServletRequest request, HttpServletResponse response) {
        return sessions.authenticated(request, response, (owner, now) -> {
            UUID key = request.getHeader("Idempotency-Key") == null ? null : JsonInput.idempotencyKey(request);
            return create(owner, key, now, JsonInput.read(request));
        });
    }

    private ResponseEntity<?> create(UUID owner, UUID key, Instant now, JsonNode body) {
        var quantity = body.path("quantity");
        var note = body.get("privateNote");
        if (!FIELDS.containsAll(body.propertyNames()) || !body.path("name").isString()
                || !quantity.isNumber() || !body.path("unit").isString()
                || (note != null && !note.isNull() && !note.isString())) {
            return JsonInput.error(400);
        }
        PrivateListItem item;
        try {
            item = new PrivateListItem(UUID.randomUUID(), body.get("name").asString(), quantity.decimalValue(),
                    body.get("unit").asString(), note == null || note.isNull() ? null : note.asString());
        } catch (IllegalArgumentException invalid) {
            return JsonInput.error(400);
        }
        int inserted = db.update("""
                INSERT INTO private_list_item(id, owner_id, creation_key, name, quantity, unit, private_note, created_at)
                VALUES (?, ?, ?, ?, ?, ?, ?, ?) ON CONFLICT (owner_id, creation_key) DO NOTHING
                """, item.id(), owner, key, item.name(), item.quantity(), item.unit(), item.privateNote(), Timestamp.from(now));
        if (inserted == 1) return ResponseEntity.status(201).body(item);
        var saved = db.queryForObject("""
                SELECT id, name, quantity, unit, private_note FROM private_list_item
                WHERE owner_id=? AND creation_key=?
                """, ITEM, owner, key);
        if (saved.name().equals(item.name()) && saved.quantity().compareTo(item.quantity()) == 0
                && saved.unit().equals(item.unit()) && java.util.Objects.equals(saved.privateNote(), item.privateNote()))
            return ResponseEntity.ok(saved);
        return ResponseEntity.status(409).body(Map.of("code", "KEY_REUSED"));
    }
}
