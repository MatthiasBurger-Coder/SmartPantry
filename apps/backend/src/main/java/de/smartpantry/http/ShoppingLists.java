package de.smartpantry.http;

import de.smartpantry.shopping.JdbcShoppingLists;
import de.smartpantry.shopping.JdbcShoppingLists.Choice;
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
    private static final String POSITIONS = "/households/{householdId}/shopping-list/positions";
    private static final Set<String> PRIVATE_FIELDS = Set.of("name", "quantity", "unit", "privateNote");
    private static final Set<String> SHARED_FIELDS = Set.of("name", "quantity", "unit", "recipient", "placement", "positionId");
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
            } catch (JdbcShoppingLists.PositionConflict conflict) {
                return ResponseEntity.status(409).body(Map.of("code", conflict.getMessage()));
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
            return created(store.addHousehold(actor, JsonInput.pathId(householdId), key, Recipient.valueOf(recipient.asString()),
                    readItem(body), now, choice(body)));
        });
    }

    @RequestMapping(path = HOUSEHOLD + "/{itemId}/sharing", method = {RequestMethod.PUT, RequestMethod.DELETE})
    ResponseEntity<?> sharing(@PathVariable String householdId, @PathVariable String itemId,
            HttpServletRequest request, HttpServletResponse response) {
        return authenticated(request, response, (actor, now) -> {
            boolean share = request.getMethod().equals("PUT");
            Choice choice = Choice.UNDECIDED;
            if (request.getContentLengthLong() > 0 || request.getHeader("Transfer-Encoding") != null) {
                var body = JsonInput.read(request);
                if (!share || !Set.of("placement","positionId").containsAll(body.propertyNames())) return JsonInput.error(400);
                choice = choice(body);
            }
            UUID key = !share && request.getHeader("Idempotency-Key") != null ? JsonInput.idempotencyKey(request) : null;
            store.share(actor, JsonInput.pathId(householdId), JsonInput.pathId(itemId), share, choice, key);
            return ResponseEntity.noContent().build();
        });
    }

    private static Choice choice(JsonNode input) {
        if (!input.has("placement") && !input.has("positionId")) return Choice.UNDECIDED;
        if (!input.path("placement").isString()) throw new JsonInput.Invalid(400);
        String mode = input.get("placement").asString();
        if (mode.equals("SEPARATE") && !input.has("positionId")) return new Choice(mode,null);
        if (mode.equals("COMBINE") && input.path("positionId").isString())
            return new Choice(mode, JsonInput.pathId(input.get("positionId").asString()));
        throw new JsonInput.Invalid(400);
    }

    @GetMapping(POSITIONS)
    ResponseEntity<?> positions(@PathVariable String householdId, HttpServletRequest request, HttpServletResponse response) {
        return authenticated(request, response, (actor, now) -> ResponseEntity.ok(store.positions(actor, JsonInput.pathId(householdId))));
    }

    @PatchMapping(POSITIONS + "/{positionId}")
    ResponseEntity<?> rename(@PathVariable String householdId, @PathVariable String positionId,
            HttpServletRequest request, HttpServletResponse response) {
        return authenticated(request, response, (actor, now) -> {
            var body = JsonInput.read(request);
            if (body.size() != 1 || !body.path("name").isString()) return JsonInput.error(400);
            String name;
            try { name = PrivateListItem.validName(body.get("name").asString()); }
            catch (IllegalArgumentException invalid) { return JsonInput.error(400); }
            store.rename(actor, JsonInput.pathId(householdId), JsonInput.pathId(positionId), name);
            return ResponseEntity.noContent().build();
        });
    }

    @PutMapping(HOUSEHOLD + "/{itemId}/open-quantity")
    ResponseEntity<?> openQuantity(@PathVariable String householdId, @PathVariable String itemId,
            HttpServletRequest request, HttpServletResponse response) {
        return authenticated(request, response, (actor, now) -> {
            var body = JsonInput.read(request);
            if (body.size() != 1 || !body.path("quantity").isNumber()) return JsonInput.error(400);
            var amount = body.get("quantity").decimalValue();
            if (amount.signum() != 0 && !PrivateListItem.validQuantity(amount)) return JsonInput.error(400);
            store.openQuantity(actor, JsonInput.pathId(householdId), JsonInput.pathId(itemId), amount);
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
