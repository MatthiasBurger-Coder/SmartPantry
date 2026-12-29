package de.smartpantry.http;

import de.smartpantry.shopping.JdbcShoppingTrips;
import de.smartpantry.shopping.CardAction;
import de.smartpantry.shopping.ShoppingSync;
import de.smartpantry.shopping.PrivateListItem;
import jakarta.servlet.http.HttpServletRequest;
import jakarta.servlet.http.HttpServletResponse;
import java.math.BigDecimal;
import java.util.HashMap;
import java.util.Map;
import java.util.Set;
import java.util.UUID;
import java.util.function.BiFunction;
import org.springframework.http.ResponseEntity;
import org.springframework.web.bind.annotation.*;
import tools.jackson.databind.JsonNode;

@RestController
@RequestMapping("/api/v1/households/{householdId}/shopping-trips")
final class ShoppingTrips {
    private final Sessions sessions;
    private final JdbcShoppingTrips trips;
    private final ShoppingSync sync;

    ShoppingTrips(Sessions sessions, JdbcShoppingTrips trips, ShoppingSync sync) {
        this.sessions = sessions;
        this.trips = trips;
        this.sync = sync;
    }

    private static Map<UUID,BigDecimal> amounts(JsonNode items, boolean zero) {
        if (!items.isArray() || items.isEmpty()) throw new JsonInput.Invalid(400);
        Map<UUID,BigDecimal> result = new HashMap<>();
        for (var line : items) {
            if (!line.isObject() || line.size()!=2) throw new JsonInput.Invalid(400);
            UUID id = JsonInput.pathId(line.path("itemId").asString(""));
            if (result.put(id,quantity(line.path("quantity"),zero).stripTrailingZeros())!=null)
                throw new JsonInput.Invalid(400);
        }
        return result;
    }

    @PostMapping("/cards")
    ResponseEntity<?> card(@PathVariable String householdId, HttpServletRequest request, HttpServletResponse response) {
        return sessions.authenticated(request,response,(actor,now) -> {
            var body = JsonInput.read(request);
            boolean correction = body.has("tripId");
            if (body.size()!=(correction ? 6 : 4)) throw new JsonInput.Invalid(400);
            var home = JsonInput.pathId(householdId);
            var action = new CardAction(JsonInput.pathId(body.path("membershipId").asString("")),
                    JsonInput.pathId(body.path("eventId").asString("")),JsonInput.pathId(body.path("positionId").asString("")),
                    amounts(body.path("expected"),false),correction ? JsonInput.pathId(body.path("tripId").asString("")) : null,
                    correction ? amounts(body.path("corrected"),true) : Map.of());
            try {
                String code = trips.card(actor,home,action);
                return ResponseEntity.status(Set.of("APPLIED","REPLAY").contains(code) ? 200 : 409)
                        .body(Map.of("code",code,"state",sync.snapshot(actor,home,now)));
            } catch (JdbcShoppingTrips.Problem denied) {
                return ResponseEntity.notFound().build();
            }
        });
    }

    private ResponseEntity<?> call(String householdId, HttpServletRequest request, HttpServletResponse response,
            BiFunction<UUID, UUID, ResponseEntity<?>> action) {
        return sessions.authenticated(request, response, (actor, now) -> {
            try { return action.apply(actor, JsonInput.pathId(householdId)); }
            catch (JdbcShoppingTrips.Problem failure) {
                if (failure.getMessage().equals("NOT_FOUND")) return ResponseEntity.notFound().build();
                return ResponseEntity.status(409).body(Map.of("code", failure.getMessage()));
            }
        });
    }

    @GetMapping
    ResponseEntity<?> open(@PathVariable String householdId, HttpServletRequest request, HttpServletResponse response) {
        return call(householdId, request, response, (actor, home) -> ResponseEntity.ok(trips.open(actor, home)));
    }

    @PostMapping
    ResponseEntity<?> start(@PathVariable String householdId, HttpServletRequest request, HttpServletResponse response) {
        return call(householdId, request, response, (actor, home) -> {
            var result = trips.start(actor, home, JsonInput.idempotencyKey(request));
            return ResponseEntity.status(result.created() ? 201 : 200).body(result.trip());
        });
    }

    @GetMapping("/{tripId}")
    ResponseEntity<?> get(@PathVariable String householdId, @PathVariable String tripId,
            HttpServletRequest request, HttpServletResponse response) {
        return call(householdId, request, response, (actor, home) -> ResponseEntity.ok(trips.get(actor, home, JsonInput.pathId(tripId))));
    }

    @DeleteMapping("/{tripId}")
    ResponseEntity<?> discard(@PathVariable String householdId, @PathVariable String tripId,
            HttpServletRequest request, HttpServletResponse response) {
        return call(householdId, request, response, (actor, home) -> {
            String raw = request.getParameter("version");
            if (raw != null && !raw.matches("[0-9]{1,16}")) throw new JsonInput.Invalid(400);
            trips.discard(actor, home, JsonInput.pathId(tripId), raw == null ? null : Long.valueOf(raw));
            return ResponseEntity.noContent().build();
        });
    }

    @PutMapping("/{tripId}/items/{itemId}")
    ResponseEntity<?> set(@PathVariable String householdId, @PathVariable String tripId, @PathVariable String itemId,
            HttpServletRequest request, HttpServletResponse response) {
        return call(householdId, request, response, (actor, home) -> {
            var body = JsonInput.read(request);
            if (!Set.of("quantity", "version","eventId","membershipId").containsAll(body.propertyNames())) throw new JsonInput.Invalid(400);
            Long version = body.has("version") ? version(body.path("version")) : null;
            if (body.has("eventId") || body.has("membershipId")) {
                if (version==null) throw new JsonInput.Invalid(400);
                return ResponseEntity.ok(trips.syncQuantity(actor,home,JsonInput.pathId(tripId),JsonInput.pathId(itemId),
                        quantity(body.path("quantity"),true),version,JsonInput.pathId(body.path("eventId").asString("")),
                        JsonInput.pathId(body.path("membershipId").asString(""))));
            }
            return ResponseEntity.ok(trips.set(actor, home, JsonInput.pathId(tripId), JsonInput.pathId(itemId),
                    quantity(body.path("quantity"), true), version));
        });
    }

    @PostMapping("/{tripId}/complete")
    ResponseEntity<?> complete(@PathVariable String householdId, @PathVariable String tripId,
            HttpServletRequest request, HttpServletResponse response) {
        return call(householdId, request, response, (actor, home) -> {
            var body = JsonInput.read(request);
            var items = body.path("items");
            if (body.size() != 2 || !items.isArray() || items.isEmpty()) throw new JsonInput.Invalid(400);
            Map<UUID, BigDecimal> selection = new HashMap<>();
            for (var line : items) {
                if (!line.isObject() || line.size() != 2 || !line.path("itemId").isString()) throw new JsonInput.Invalid(400);
                UUID item = JsonInput.pathId(line.get("itemId").asString());
                if (selection.put(item, quantity(line.path("quantity"), false)) != null) throw new JsonInput.Invalid(400);
            }
            return ResponseEntity.ok(trips.complete(actor, home, JsonInput.pathId(tripId), version(body.path("version")), selection));
        });
    }

    static BigDecimal quantity(JsonNode value, boolean allowZero) {
        if (!value.isNumber()) throw new JsonInput.Invalid(400);
        var amount = value.decimalValue();
        if (!PrivateListItem.validQuantity(amount) && !(allowZero && amount.signum() == 0)) throw new JsonInput.Invalid(400);
        return amount;
    }

    static long version(JsonNode value) {
        if (!value.isIntegralNumber() || !value.canConvertToLong() || value.longValue() < 0
                || value.longValue() > 9007199254740991L) throw new JsonInput.Invalid(400);
        return value.longValue();
    }
}
