package de.smartpantry.http;

import de.smartpantry.shopping.JdbcShoppingLists;
import de.smartpantry.shopping.JdbcShoppingLists.Choice;
import de.smartpantry.shopping.JdbcShoppingLists.Recipient;
import de.smartpantry.shopping.PrivateListItem;
import de.smartpantry.shopping.ShoppingSync;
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
    private static final Set<String> SHARED_FIELDS = Set.of("name", "quantity", "unit", "recipient", "membershipId", "placement", "positionId");
    private final Sessions sessions;
    private final JdbcShoppingLists store;
    private final ShoppingSync sync;

    ShoppingLists(Sessions sessions, JdbcShoppingLists store, ShoppingSync sync) {
        this.sessions = sessions;
        this.store = store;
        this.sync = sync;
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
                    || !Set.of("SELF", "MEMBER", "ALL").contains(recipient.asString())) return JsonInput.error(400);
            boolean assigned = "MEMBER".equals(recipient.asString());
            if (assigned != body.has("membershipId") || assigned && !body.path("membershipId").isString())
                return JsonInput.error(400);
            UUID membership = assigned ? JsonInput.pathId(body.get("membershipId").asString()) : null;
            return created(store.addHousehold(actor, JsonInput.pathId(householdId), key, Recipient.valueOf(recipient.asString()),
                    membership, readItem(body), now, choice(body)));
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
        return authenticated(request, response, (actor, now) -> {
            UUID home=JsonInput.pathId(householdId);
            return ResponseEntity.ok("1".equals(request.getHeader("X-Shopping-Edit-Context"))
                    ? sync.editablePositions(actor,home,now) : store.positions(actor,home));
        });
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
            sync.online(actor, JsonInput.pathId(householdId), ShoppingSync.Field.NAME, JsonInput.pathId(positionId), name, now);
            return ResponseEntity.noContent().build();
        });
    }

    @DeleteMapping(POSITIONS + "/{positionId}")
    ResponseEntity<?> removePosition(@PathVariable String householdId, @PathVariable String positionId,
            HttpServletRequest request, HttpServletResponse response) {
        return authenticated(request, response, (actor, now) -> {
            store.removePosition(actor, JsonInput.pathId(householdId), JsonInput.pathId(positionId));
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
            sync.online(actor, JsonInput.pathId(householdId), ShoppingSync.Field.OPEN_QUANTITY, JsonInput.pathId(itemId), amount.stripTrailingZeros().toPlainString(), now);
            return ResponseEntity.noContent().build();
        });
    }

    private static final String SYNC = "/households/{householdId}/shopping-list/sync";

    @GetMapping(SYNC + "/changes/{membershipId}")
    ResponseEntity<?> changes(@PathVariable String householdId, @PathVariable String membershipId,
                              HttpServletRequest request, HttpServletResponse response) {
        return authenticated(request,response,(actor,now) -> ResponseEntity.ok(Map.of("revision",
                sync.revision(actor,JsonInput.pathId(householdId),JsonInput.pathId(membershipId)))));
    }

    @GetMapping(SYNC)
    ResponseEntity<?> snapshot(@PathVariable String householdId, HttpServletRequest request, HttpServletResponse response) {
        return authenticated(request,response,(actor,now) -> ResponseEntity.ok(sync.snapshot(actor,JsonInput.pathId(householdId),now)));
    }

    @PostMapping(SYNC)
    ResponseEntity<?> synchronize(@PathVariable String householdId, HttpServletRequest request, HttpServletResponse response) {
        return authenticated(request,response,(actor,now) -> {
            var input = JsonInput.read(request);
            if (!Set.copyOf(input.propertyNames()).equals(Set.of("eventId","membershipId","field","targetId","value",
                    "baseVersion","anchorTime","changedAt"))) return JsonInput.error(400);
            var version = input.path("baseVersion");
            if (!version.isIntegralNumber() || !version.canConvertToLong() || version.longValue()<0 ||
                    version.longValue()>9007199254740991L) return JsonInput.error(400);
            try {
                var field=ShoppingSync.Field.valueOf(input.path("field").asString(""));
                var raw=input.path("value");
                String value;
                if (field==ShoppingSync.Field.NAME && raw.isString()) value=PrivateListItem.validName(raw.asString());
                else if (field==ShoppingSync.Field.OPEN_QUANTITY && raw.isNumber() &&
                        (raw.decimalValue().signum()==0 || PrivateListItem.validQuantity(raw.decimalValue())))
                    value=raw.decimalValue().stripTrailingZeros().toPlainString();
                else return JsonInput.error(400);
                var change=new ShoppingSync.Change(JsonInput.pathId(input.path("eventId").asString("")),
                        JsonInput.pathId(input.path("membershipId").asString("")),field,JsonInput.pathId(input.path("targetId").asString("")),
                        value,version.longValue(),instant(input.path("anchorTime")),instant(input.path("changedAt")));
                return ResponseEntity.ok(sync.sync(actor,JsonInput.pathId(householdId),change,now));
            } catch (IllegalArgumentException ex) { return JsonInput.error(400); }
        });
    }

    private static Instant instant(JsonNode node) {
        if (node.isNull()) return null;
        if (!node.isString()) throw new JsonInput.Invalid(400);
        try {
            Instant value=Instant.parse(node.asString());
            // Für Geräte mit nicht darstellbarer Jahreszahl fehlt ein zuverlässiger Zeitbezug.
            value.toEpochMilli();
            return value;
        } catch (java.time.DateTimeException | ArithmeticException invalid) { return null; }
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
