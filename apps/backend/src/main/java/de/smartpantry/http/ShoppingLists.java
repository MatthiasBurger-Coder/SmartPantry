package de.smartpantry.http;

import de.smartpantry.shopping.JdbcShoppingLists;
import de.smartpantry.shopping.JdbcShoppingLists.Recipient;
import de.smartpantry.shopping.PrivateListItem;
import jakarta.servlet.http.HttpServletRequest;
import jakarta.servlet.http.HttpServletResponse;
import java.time.Instant;
import java.util.Map;
import java.util.Set;
import java.util.UUID;
import java.util.function.BiFunction;
import org.springframework.http.ResponseEntity;
import org.springframework.web.bind.annotation.*;
import tools.jackson.databind.JsonNode;

@RestController
@RequestMapping("/api/v1")
final class ShoppingLists {
    private static final String PERSONAL = "/me/shopping-list/items";
    private static final String HOUSEHOLD = "/households/{householdId}/shopping-list/items";
    private static final Set<String> PRIVATE_FIELDS = Set.of("name", "quantity", "unit", "privateNote");
    private static final Set<String> SHARED_FIELDS = Set.of("name", "quantity", "unit", "recipient");
    private final Sessions sessions;
    private final JdbcShoppingLists store;

    ShoppingLists(Sessions sessions, JdbcShoppingLists store) {
        this.sessions = sessions;
        this.store = store;
    }

    private ResponseEntity<?> authenticated(HttpServletRequest request, HttpServletResponse response,
            BiFunction<UUID, Instant, ResponseEntity<?>> action) {
        return sessions.authenticated(request, response, (actor, now) -> {
            try {
                return action.apply(actor, now);
            } catch (JdbcShoppingLists.NotFound denied) {
                return ResponseEntity.notFound().build();
            } catch (JdbcShoppingLists.KeyReused conflict) {
                return ResponseEntity.status(409).body(Map.of("code", "KEY_REUSED"));
            } catch (JdbcShoppingLists.ItemReserved reserved) {
                return ResponseEntity.status(409).body(Map.of("code", "ITEM_RESERVED"));
            }
        });
    }

    @GetMapping(PERSONAL)
    ResponseEntity<?> personal(HttpServletRequest request, HttpServletResponse response) {
        return authenticated(request, response, (actor, now) -> ResponseEntity.ok(store.personal(actor)));
    }

    @PostMapping(PERSONAL)
    ResponseEntity<?> addPrivate(HttpServletRequest request, HttpServletResponse response) {
        return authenticated(request, response, (actor, now) -> {
            UUID key = request.getHeader("Idempotency-Key") == null ? null : JsonInput.idempotencyKey(request);
            var body = JsonInput.read(request);
            if (!PRIVATE_FIELDS.containsAll(body.propertyNames())) return JsonInput.error(400);
            return created(store.addPrivate(actor, key, readItem(body), now));
        });
    }

    @GetMapping(HOUSEHOLD)
    ResponseEntity<?> household(@PathVariable String householdId, HttpServletRequest request, HttpServletResponse response) {
        return authenticated(request, response, (actor, now) -> ResponseEntity.ok(store.household(actor, JsonInput.pathId(householdId))));
    }

    @PostMapping(HOUSEHOLD)
    ResponseEntity<?> addHousehold(@PathVariable String householdId, HttpServletRequest request, HttpServletResponse response) {
        return authenticated(request, response, (actor, now) -> {
            UUID key = JsonInput.idempotencyKey(request);
            var body = JsonInput.read(request);
            var recipient = body.path("recipient");
            if (!SHARED_FIELDS.containsAll(body.propertyNames()) || !recipient.isString()
                    || !Set.of("SELF", "ALL").contains(recipient.asString())) return JsonInput.error(400);
            return created(store.addHousehold(actor, JsonInput.pathId(householdId), key, Recipient.valueOf(recipient.asString()), readItem(body), now));
        });
    }

    @RequestMapping(path = HOUSEHOLD + "/{itemId}/sharing", method = {RequestMethod.PUT, RequestMethod.DELETE})
    ResponseEntity<?> sharing(@PathVariable String householdId, @PathVariable String itemId,
            HttpServletRequest request, HttpServletResponse response) {
        return authenticated(request, response, (actor, now) -> {
            store.share(actor, JsonInput.pathId(householdId), JsonInput.pathId(itemId), request.getMethod().equals("PUT"));
            return ResponseEntity.noContent().build();
        });
    }

    private static ResponseEntity<?> created(JdbcShoppingLists.Created<?> result) {
        return ResponseEntity.status(result.replay() ? 200 : 201).body(result.item());
    }

    private static PrivateListItem readItem(JsonNode body) {
        var quantity = body.path("quantity");
        var note = body.get("privateNote");
        if (!body.path("name").isString() || !quantity.isNumber() || !body.path("unit").isString()
                || (note != null && !note.isNull() && !note.isString())) throw new JsonInput.Invalid(400);
        try {
            return new PrivateListItem(UUID.randomUUID(), body.get("name").asString(), quantity.decimalValue(),
                    body.get("unit").asString(), note == null || note.isNull() ? null : note.asString());
        } catch (IllegalArgumentException invalid) {
            throw new JsonInput.Invalid(400);
        }
    }
}
