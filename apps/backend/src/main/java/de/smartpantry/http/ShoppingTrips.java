package de.smartpantry.http;

import de.smartpantry.shopping.JdbcShoppingTrips;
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
    ShoppingTrips(Sessions sessions, JdbcShoppingTrips trips) { this.sessions = sessions; this.trips = trips; }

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
            trips.discard(actor, home, JsonInput.pathId(tripId));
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
