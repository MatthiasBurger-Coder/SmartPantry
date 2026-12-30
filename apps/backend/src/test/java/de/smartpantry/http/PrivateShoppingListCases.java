package de.smartpantry.http;

import de.smartpantry.registration.Registration;
import java.util.UUID;
import java.util.concurrent.CountDownLatch;
import java.util.concurrent.Executors;
import java.util.concurrent.TimeUnit;
import org.junit.jupiter.api.Test;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.boot.test.context.SpringBootTest;
import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.test.web.servlet.MockMvc;
import org.springframework.test.web.servlet.request.MockHttpServletRequestBuilder;
import org.springframework.mock.web.MockHttpServletResponse;
import org.springframework.test.web.servlet.setup.MockMvcBuilders;
import org.springframework.web.context.WebApplicationContext;

import static org.junit.jupiter.api.Assertions.*;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.*;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.*;

@SpringBootTest(properties = {
        "smartpantry.code-secret=only-for-synthetic-test-data-123456", "smartpantry.terms-version=B"
})
abstract class PrivateShoppingListCases {
    private static final String ITEMS = "/api/v1/me/shopping-list/items";
    private static final String SHARED = "/api/v1/households/{householdId}/shopping-list/items";
    private static final String SHARING = SHARED + "/{itemId}/sharing";
    private static final String POSITIONS = "/api/v1/households/{householdId}/shopping-list/positions";
    private static final String OWN_QUANTITY = SHARED + "/{itemId}/open-quantity";
    private static final String TRIPS = "/api/v1/households/{householdId}/shopping-trips";
    private static final String MARK = TRIPS + "/{tripId}/items/{itemId}";
    private static final String FINISH = TRIPS + "/{tripId}/complete";
    private static final String COFFEE = """
            {"name":" Kaffee ","quantity":0.5,"unit":"kg","privateNote":"Nur für Alex"}
            """;

    @Autowired Registration registration;
    @Autowired JdbcTemplate db;
    @Autowired WebApplicationContext context;

    private String login(MockMvc mvc, String name) throws Exception {
        String email = name + "-" + UUID.randomUUID() + "@example.invalid";
        String password = "only-for-local-tests";
        var id = registration.register(new Registration.Request(name, email, password, true,
                null, null, null, null, null, null, null));
        db.update("UPDATE user_account SET email_verified=TRUE WHERE id=?", id);
        db.update("UPDATE user_credentials SET status='ACTIVE' WHERE user_id=?", id);
        var response = mvc.perform(post("/api/v1/session").secure(true).header("X-Client", "android")
                        .contentType("application/json").content(JsonInput.JSON.writeValueAsString(
                                java.util.Map.of("email", email, "password", password))))
                .andExpect(status().isOk()).andReturn().getResponse();
        return "Bearer " + JsonInput.JSON.readTree(response.getContentAsString()).required("token").asString();
    }

    private MockHttpServletResponse call(MockMvc mvc, String token, MockHttpServletRequestBuilder request, int status) throws Exception {
        return mvc.perform(request.secure(true).header("Authorization", token).contentType("application/json"))
                .andExpect(status().is(status)).andReturn().getResponse();
    }

    private static String id(MockHttpServletResponse response) {
        return JsonInput.JSON.readTree(response.getContentAsByteArray()).required("id").asString();
    }

    record Shoppers(MockMvc mvc, String house, String alex, String lisa) {}

    private static final String SYNC = "/api/v1/households/{householdId}/shopping-list/sync";

    private tools.jackson.databind.JsonNode syncState(Shoppers s,String actor) throws Exception {
        var response=call(s.mvc,actor,get(SYNC,s.house),200);
        OpenApiResponse.assertMatches(SYNC,"get",response);
        return JsonInput.JSON.readTree(response.getContentAsByteArray());
    }

    private tools.jackson.databind.node.ObjectNode event(String member,String field,String target,long version,
            java.time.Instant anchor,java.time.Instant changed) {
        return JsonInput.JSON.createObjectNode().put("eventId",UUID.randomUUID().toString()).put("membershipId",member)
                .put("field",field).put("targetId",target).put("baseVersion",version)
                .put("anchorTime",anchor.toString()).put("changedAt",changed.toString());
    }

    private tools.jackson.databind.JsonNode synchronize(Shoppers s,String actor,tools.jackson.databind.JsonNode event,int status) throws Exception {
        var response=call(s.mvc,actor,post(SYNC,s.house).content(event.toString()),status);
        OpenApiResponse.assertMatches(SYNC,"post",response);
        return status==200 ? JsonInput.JSON.readTree(response.getContentAsByteArray()) : null;
    }

    @Test void delayedEventsUseFieldTimeAndDurableSequenceAcrossClients() throws Exception {
        var s=shoppers();
        String demand=item(s,s.lisa,"Glas",3);
        var lisa=syncState(s,s.lisa);
        var alex=syncState(s,s.alex);
        String target=lisa.at("/positions/0/id").asString();
        String member=lisa.required("membershipId").asString();
        var received=java.time.Instant.parse(alex.required("serverTime").asString()).truncatedTo(java.time.temporal.ChronoUnit.MILLIS);
        var nine=received.minusSeconds(10800);
        var ten=nine.plusSeconds(3600);
        var eleven=ten.plusSeconds(3600);
        var later=event(alex.required("membershipId").asString(),"NAME",target,0,nine,eleven).put("value","Alex um elf");
        long alexVersion=synchronize(s,s.alex,later,200).required("version").asLong();
        var earlier=event(member,"NAME",target,0,nine,ten).put("value","Lisa um zehn");
        var conflict=synchronize(s,s.lisa,earlier,200);
        assertEquals("CONFLICT",conflict.required("status").asString());
        assertEquals(alexVersion,conflict.required("version").asLong());
        assertEquals(conflict,synchronize(s,s.lisa,earlier,200));
        synchronize(s,s.lisa,earlier.deepCopy().put("value","Andere Eingabe"),409);
        var notices=call(s.mvc,s.lisa,get("/api/v1/me/notifications"),200);
        OpenApiResponse.assertMatches("/api/v1/me/notifications","get",notices);
        var rows=JsonInput.JSON.readTree(notices.getContentAsByteArray());
        assertEquals(1,rows.size());
        assertEquals("Lisa um zehn",rows.at("/0/discardedValue").asString());
        assertEquals("Alex um elf",syncState(s,s.lisa).at("/positions/0/name").asString());
        var equal=event(member,"NAME",target,0,nine,eleven).put("value","Gleichstand");
        long tieVersion=synchronize(s,s.lisa,equal,200).required("version").asLong();
        assertTrue(tieVersion>alexVersion);
        assertEquals("Gleichstand",syncState(s,s.alex).at("/positions/0/name").asString());
        var alexNotice=JsonInput.JSON.readTree(call(s.mvc,s.alex,get("/api/v1/me/notifications"),200).getContentAsByteArray());
        assertEquals("Alex um elf",alexNotice.at("/0/discardedValue").asString());
        var badClock=event(member,"NAME",target,0,nine,received.plusSeconds(1800)).put("value","Zu spät");
        assertEquals("CONFLICT",synchronize(s,s.lisa,badClock,200).required("status").asString());
        var independent=event(member,"OPEN_QUANTITY",demand,0,nine,ten).put("value",2);
        assertEquals("APPLIED",synchronize(s,s.lisa,independent,200).required("status").asString());
        assertEquals(2,syncState(s,s.alex).at("/positions/0/quantity").asInt());
        assertEquals("Gleichstand",syncState(s,s.alex).at("/positions/0/name").asString());
        call(s.mvc,s.lisa,delete("/api/v1/me/household/membership/"+member),204);
        synchronize(s,s.lisa,independent,404);
        var expired=JsonInput.JSON.readTree(call(s.mvc,s.lisa,get("/api/v1/me/notifications"),200).getContentAsByteArray());
        for (var entry : expired) assertFalse(entry.has("discardedValue"));
    }

    @Test void onlineWritesAndCompletedTripsTakePartInSynchronization() throws Exception {
        var s=shoppers();
        String demand=item(s,s.lisa,"Hafer",3);
        var view=syncState(s,s.lisa);
        String member=view.required("membershipId").asString();
        String position=view.at("/positions/0/id").asString();
        var start=java.time.Instant.parse(view.required("serverTime").asString());
        call(s.mvc,s.alex,patch(POSITIONS+"/{id}",s.house,position).content("{\"name\":\"Online\"}"),204);
        var old=event(member,"NAME",position,0,start,start.minusSeconds(30)).put("value","Offline");
        assertEquals("CONFLICT",synchronize(s,s.lisa,old,200).required("status").asString());
        String cart=trip(s,s.alex);
        call(s.mvc,s.alex,mark(s,cart,demand,"1"),200);
        call(s.mvc,s.alex,post(FINISH,s.house,cart).content(confirm(1,demand,"1")),200);
        var quantity=event(member,"OPEN_QUANTITY",demand,0,start,start).put("value",3);
        assertEquals("CONFLICT",synchronize(s,s.lisa,quantity,200).required("status").asString());
        assertEquals(2,syncState(s,s.lisa).at("/positions/0/quantity").asInt());
        quantity.put("membershipId",UUID.randomUUID().toString());
        synchronize(s,s.lisa,quantity,404);
    }

    @Test void concurrentEqualTimesConvergeAcrossSessionsAndInvalidClockCannotOverwrite() throws Exception {
        var s=shoppers();
        item(s,s.alex,"Brot",1);
        var alex=syncState(s,s.alex);
        var lisa=syncState(s,s.lisa);
        String target=lisa.at("/positions/0/id").asString();
        var time=java.time.Instant.parse(alex.required("serverTime").asString());
        var first=event(alex.required("membershipId").asString(),"NAME",target,0,time,time).put("value","Roggen");
        var second=event(lisa.required("membershipId").asString(),"NAME",target,0,time,time).put("value","Weizen");
        try (var pool=Executors.newFixedThreadPool(2)) {
            var start=new CountDownLatch(1);
            var a=pool.submit(() -> { start.await(); return synchronize(s,s.alex,first,200); });
            var b=pool.submit(() -> { start.await(); return synchronize(s,s.lisa,second,200); });
            start.countDown();
            long va=a.get(15,TimeUnit.SECONDS).required("version").asLong();
            long vb=b.get(15,TimeUnit.SECONDS).required("version").asLong();
            assertNotEquals(va,vb);
            String expected=va>vb ? "Roggen" : "Weizen";
            assertEquals(expected,syncState(s,s.alex).at("/positions/0/name").asString());
            assertEquals(expected,syncState(s,s.lisa).at("/positions/0/name").asString());
            var missing=event(lisa.required("membershipId").asString(),"NAME",target,Math.max(va,vb),time,time)
                    .putNull("anchorTime").putNull("changedAt").put("value","Ohne Uhr");
            assertEquals("APPLIED",synchronize(s,s.lisa,missing,200).required("status").asString());
            missing.put("eventId",UUID.randomUUID().toString()).put("value","Alter Stand");
            assertEquals("CONFLICT",synchronize(s,s.lisa,missing,200).required("status").asString());
        }
    }

    @Test void cartReceiptRebasesOnlyItsOwnChangeEvenAfterAnInterruptedReply() throws Exception {
        var s=shoppers();
        String demand=item(s,s.lisa,"Gläser",4);
        var snapshot=syncState(s,s.lisa);
        String member=snapshot.required("membershipId").asString();
        String cart=trip(s,s.lisa);
        var request=JsonInput.JSON.createObjectNode().put("eventId",UUID.randomUUID().toString()).put("membershipId",member)
                .put("version",0).put("quantity",1);
        var response=call(s.mvc,s.lisa,put(MARK,s.house,cart,demand).content(request.toString()),200);
        OpenApiResponse.assertMatches(MARK,"put",response);
        var transition=JsonInput.JSON.readTree(response.getContentAsByteArray()).required("quantityTransition");
        assertEquals(0,transition.required("previousVersion").asLong());
        long version=transition.required("version").asLong();
        assertTrue(version>0);
        // Nach der verlorenen Antwort reserviert Alex eine weitere Teilmenge desselben Bedarfs.
        String other=trip(s,s.alex);
        call(s.mvc,s.alex,mark(s,other,demand,"1"),200);
        var retry=call(s.mvc,s.lisa,put(MARK,s.house,cart,demand).content(request.toString()),200);
        assertEquals(transition,JsonInput.JSON.readTree(retry.getContentAsByteArray()).required("quantityTransition"));
        var now=java.time.Instant.parse(snapshot.required("serverTime").asString());
        var delayed=event(member,"OPEN_QUANTITY",demand,version,now,now).put("value",3);
        assertEquals("CONFLICT",synchronize(s,s.lisa,delayed,200).required("status").asString());
        call(s.mvc,s.lisa,put(MARK,s.house,cart,demand).content(request.put("quantity",2).toString()),409);
        assertEquals(4,syncState(s,s.lisa).at("/positions/0/quantity").asInt());
        call(s.mvc,s.lisa,post(FINISH,s.house,cart).content(confirm(1,demand,"1")),200);
        call(s.mvc,s.lisa,put(MARK,s.house,cart,demand).content(request.put("quantity",1).toString()),409);
    }

    private Shoppers shoppers() throws Exception {
        var mvc = MockMvcBuilders.webAppContextSetup(context).build();
        String alex = login(mvc, "Alex"), lisa = login(mvc, "Lisa");
        String house = id(call(mvc, alex, post("/api/v1/me/household").header("Idempotency-Key", UUID.randomUUID())
                .content("{\"name\":\"Einkauf\"}"), 201));
        String member = id(call(mvc, lisa, get("/api/v1/session"), 200));
        db.update("INSERT INTO household_member(user_id,household_id,role) VALUES (?,?,'MEMBER')",
                UUID.fromString(member), UUID.fromString(house));
        return new Shoppers(mvc, house, alex, lisa);
    }

    private String item(Shoppers s, String actor, String name, int quantity) throws Exception {
        return id(call(s.mvc, actor, post(SHARED, s.house).header("Idempotency-Key", UUID.randomUUID()).content(
                JsonInput.JSON.writeValueAsString(java.util.Map.of("name", name, "quantity", quantity, "unit", "Stück", "recipient", "SELF"))), 201));
    }

    @Test void overviewShowsOnlyMyRowsAndCountsBeyondPreview() throws Exception {
        var s=shoppers();
        String path="/api/v1/me/overview";
        s.mvc.perform(get(path).secure(true)).andExpect(status().isUnauthorized());
        item(s,s.alex,"Apfel",1);
        call(s.mvc,s.alex,post(ITEMS).content(COFFEE),201);
        var mixed=JsonInput.JSON.readTree(call(s.mvc,s.alex,get(path),200).getContentAsByteArray());
        assertEquals(2,mixed.at("/shopping/preview").size());
        for (var entry : mixed.at("/shopping/preview")) {
            assertEquals("Apfel".equals(entry.get("name").asString()),entry.required("shared").asBoolean());
        }
        for(int i=0;i<4;i++) call(s.mvc,s.alex,post(ITEMS).content(COFFEE),201);
        item(s,s.lisa,"Brot",1);
        var response=call(s.mvc,s.alex,get(path),200);
        OpenApiResponse.assertMatches(path,"get",response);
        var view=JsonInput.JSON.readTree(response.getContentAsByteArray());
        assertEquals(6,view.at("/shopping/total").asInt());
        assertEquals(6,view.at("/shopping/today").asInt());
        assertEquals(1,view.at("/shopping/shared").asInt());
        assertEquals(4,view.at("/shopping/preview").size());
        assertEquals(2,view.at("/household/members").asInt());
        assertEquals("ADMIN",view.at("/household/role").asString());
        assertFalse(view.toString().contains("Nur für Alex"));
        var single=login(s.mvc,"Toni");
        var empty=call(s.mvc,single,get(path),200);
        OpenApiResponse.assertMatches(path,"get",empty);
        var other=JsonInput.JSON.readTree(empty.getContentAsByteArray());
        assertTrue(other.at("/household").isNull());
        assertEquals(0,other.at("/shopping/total").asInt());
        assertTrue(other.at("/shopping/preview").isEmpty());
    }

    private static final String CARDS = TRIPS + "/cards";

    private tools.jackson.databind.node.ObjectNode take(Shoppers s,String actor) throws Exception {
        var state=syncState(s,actor);
        var position=state.at("/positions/0");
        var action=JsonInput.JSON.createObjectNode().put("eventId",UUID.randomUUID().toString())
                .put("membershipId",state.path("membershipId").asString()).put("positionId",position.path("id").asString());
        var lines=action.putArray("expected");
        for (var row : position.path("shares"))
            lines.addObject().put("itemId",row.path("id").asString()).put("quantity",row.path("quantity").decimalValue());
        return action;
    }

    private tools.jackson.databind.JsonNode card(Shoppers s,String actor,tools.jackson.databind.JsonNode action,int status) throws Exception {
        var response=call(s.mvc,actor,post(CARDS,s.house).content(action.toString()),status);
        OpenApiResponse.assertMatches(CARDS,"post",response);
        return JsonInput.JSON.readTree(response.getContentAsByteArray());
    }

    @Test void cardIsAtomicAndReplayAfterReturnDoesNotTakeAgain() throws Exception {
        var s=shoppers();
        String first=item(s,s.alex,"Milch",1);
        String position=syncState(s,s.alex).at("/positions/0/id").asString();
        var input=JsonInput.JSON.createObjectNode().put("name","Milch").put("unit","Stück").put("quantity",3)
                .put("placement","COMBINE").put("positionId",position).put("recipient","SELF");
        String second=id(call(s.mvc,s.lisa,post(SHARED,s.house).header("Idempotency-Key",UUID.randomUUID()).content(input.toString()),201));
        var old=take(s,s.alex);
        for (String id : java.util.List.of(first,second))
            call(s.mvc,s.alex,put(OWN_QUANTITY,s.house,id).content("{\"quantity\":2}"),204);
        assertTrue(card(s,s.alex,old,409).at("/state/trips").isEmpty());
        var action=take(s,s.alex);
        item(s,s.lisa,"Brot",1);
        var revision=syncState(s,s.alex).path("revision");
        var last=java.util.Collections.max(java.util.List.of(UUID.fromString(first),UUID.fromString(second)));
        db.execute("ALTER TABLE shopping_trip_item ADD CONSTRAINT test_card_failure CHECK (item_id <> '"+last+"')");
        try {
            call(s.mvc,s.alex,post(CARDS,s.house).content(action.toString()),503);
        } finally { db.execute("ALTER TABLE shopping_trip_item DROP CONSTRAINT test_card_failure"); }
        var rolledBack=syncState(s,s.alex);
        assertEquals(revision,rolledBack.path("revision"));
        assertTrue(rolledBack.path("trips").isEmpty());
        var trip=card(s,s.alex,action,200).at("/state/trips/0");
        assertEquals(2,trip.path("items").size());
        var correction=action.deepCopy().put("eventId",UUID.randomUUID().toString()).put("tripId",trip.path("id").asString());
        var lines=correction.putArray("corrected");
        for (String id : java.util.List.of(first,second)) lines.addObject().put("itemId",id).put("quantity",0);
        assertTrue(card(s,s.alex,correction,200).at("/state/trips/0/items").isEmpty());
        var replay=card(s,s.alex,action,200);
        assertEquals("REPLAY",replay.path("code").asString());
        assertTrue(replay.at("/state/trips/0/items").isEmpty());
        action.put("eventId",UUID.randomUUID().toString());
        assertEquals(2,card(s,s.alex,action,200).at("/state/trips/0/items").size());
        call(s.mvc,s.alex,delete(TRIPS+"/{id}",s.house,trip.path("id").asString())
                .param("version",trip.path("version").asString()),409);
        assertEquals(2,syncState(s,s.lisa).at("/trips/0/items").size());
    }

    @Test void lastPackHasOneWinnerAndPrivateWritesDoNotSignal() throws Exception {
        var s=shoppers();
        item(s,s.alex,"Brot",1);
        var a=take(s,s.alex);
        var b=take(s,s.lisa);
        var path=SYNC+"/changes/{membershipId}";
        var member=a.path("membershipId").asString();
        var before=call(s.mvc,s.alex,get(path,s.house,member),200);
        OpenApiResponse.assertMatches(path,"get",before);
        call(s.mvc,s.lisa,get(path,s.house,member),404);
        call(s.mvc,s.lisa,post(ITEMS).header("Idempotency-Key",UUID.randomUUID()).content(COFFEE),201);
        assertEquals(before.getContentAsString(),call(s.mvc,s.alex,get(path,s.house,member),200).getContentAsString());
        try (var pool=Executors.newFixedThreadPool(2)) {
            var start=new CountDownLatch(1);
            var results=java.util.List.of(a,b).stream().map(op -> pool.submit(() -> {
                start.await();
                return s.mvc.perform(post(CARDS,s.house).secure(true).header("Authorization",op==a?s.alex:s.lisa)
                        .contentType("application/json").content(op.toString())).andReturn().getResponse().getStatus();
            })).toList();
            start.countDown();
            assertEquals(java.util.Set.of(200,409),java.util.Set.of(results.getFirst().get(10,TimeUnit.SECONDS),
                    results.getLast().get(10,TimeUnit.SECONDS)));
        }
        assertEquals(1,syncState(s,s.alex).path("trips").size());
        assertNotEquals(before.getContentAsString(),call(s.mvc,s.alex,get(path,s.house,member),200).getContentAsString());
    }

    private String trip(Shoppers s, String actor) throws Exception {
        UUID key = UUID.randomUUID();
        var opened = call(s.mvc, actor, post(TRIPS, s.house).header("Idempotency-Key", key), 201);
        OpenApiResponse.assertMatches(TRIPS, "post", opened);
        assertEquals(id(opened), id(call(s.mvc, actor, post(TRIPS, s.house).header("Idempotency-Key", key), 200)));
        return id(opened);
    }

    private MockHttpServletRequestBuilder mark(Shoppers s, String trip, String item, String quantity) {
        return put(MARK, s.house, trip, item).content("{\"quantity\":" + quantity + "}");
    }

    private String confirm(long version, String item, String quantity) {
        return """
                {"version":%d,"items":[{"itemId":"%s","quantity":%s}]}
                """.formatted(version, item, quantity);
    }

    @Test void competingTripsCannotClaimTheSameQuantityButCanSplitOneDemand() throws Exception {
        var s = shoppers();
        String demand = item(s, s.lisa, "Gläser", 2);
        String a = trip(s, s.alex), b = trip(s, s.lisa);
        var start = new CountDownLatch(1);
        try (var pool = Executors.newFixedThreadPool(2)) {
            var first = pool.submit(() -> {
                start.await();
                return s.mvc.perform(mark(s,a,demand,"2").secure(true).header("Authorization",s.alex)
                        .contentType("application/json")).andReturn().getResponse().getStatus();
            });
            var second = pool.submit(() -> {
                start.await();
                return s.mvc.perform(mark(s,b,demand,"2").secure(true).header("Authorization",s.lisa)
                        .contentType("application/json")).andReturn().getResponse().getStatus();
            });
            start.countDown();
            int alexStatus = first.get(10, TimeUnit.SECONDS), lisaStatus = second.get(10, TimeUnit.SECONDS);
            assertEquals(java.util.Set.of(200,409), java.util.Set.of(alexStatus,lisaStatus));
            call(s.mvc, alexStatus == 200 ? s.alex : s.lisa, mark(s,alexStatus == 200 ? a : b,demand,"1"), 200);
            call(s.mvc, alexStatus == 200 ? s.lisa : s.alex, mark(s,alexStatus == 200 ? b : a,demand,"1"), 200);
        }
        var open = call(s.mvc, s.alex, get(TRIPS,s.house), 200);
        OpenApiResponse.assertMatches(TRIPS, "get", open);
        var trips = JsonInput.JSON.readTree(open.getContentAsByteArray());
        assertEquals(2, trips.size());
        for (var t : trips) {
            assertEquals(1, t.required("items").size());
            assertEquals(1, t.at("/items/0/quantity").asInt());
        }
        call(s.mvc, s.alex, mark(s,b,demand,"0"), 404);
        call(s.mvc, s.lisa, delete(SHARING,s.house,demand), 409);
        var cancelled = call(s.mvc, s.alex, delete(TRIPS + "/{tripId}",s.house,a), 204);
        OpenApiResponse.assertMatches(TRIPS + "/{tripId}", "delete", cancelled);
        call(s.mvc, s.alex, delete(TRIPS + "/{tripId}",s.house,a), 204);
        call(s.mvc, s.lisa, mark(s,b,demand,"0"), 200);
        call(s.mvc, s.lisa, delete(SHARING,s.house,demand), 204);
    }

    @Test void reviewedPartialCompletionPreservesOtherCartsAndArchivesOnlyOnce() throws Exception {
        var s = shoppers();
        String milk = item(s,s.lisa,"Milch",2), bread = item(s,s.alex,"Brot",1), tea = item(s,s.alex,"Tee",1);
        String a = trip(s,s.alex), b = trip(s,s.lisa);
        call(s.mvc,s.alex,mark(s,a,milk,"1"),200);
        var selection = call(s.mvc,s.alex,mark(s,a,tea,"1"),200);
        OpenApiResponse.assertMatches(MARK,"put",selection);
        call(s.mvc,s.lisa,mark(s,b,bread,"1"),200);
        call(s.mvc,s.lisa,mark(s,b,milk,"1"),200);
        call(s.mvc,s.alex,post(FINISH,s.house,a).content(confirm(1,milk,"0.5")),409);
        call(s.mvc,s.alex,post(FINISH,s.house,a).content(confirm(2,milk,"1.5")),409);
        var receipt = call(s.mvc,s.alex,post(FINISH,s.house,a).content(confirm(2,milk,"0.5")),200);
        OpenApiResponse.assertMatches(FINISH,"post",receipt);
        assertEquals("COMPLETED", JsonInput.JSON.readTree(receipt.getContentAsByteArray()).required("status").asString());
        assertEquals(1, JsonInput.JSON.readTree(receipt.getContentAsByteArray()).required("items").size());
        assertEquals(receipt.getContentAsString(),
                call(s.mvc,s.alex,post(FINISH,s.house,a).content(confirm(2,milk,"0.50")),200).getContentAsString());
        call(s.mvc,s.lisa,get(TRIPS + "/{tripId}",s.house,a),404);
        var other = JsonInput.JSON.readTree(call(s.mvc,s.lisa,get(TRIPS,s.house),200).getContentAsByteArray());
        assertEquals(1, other.size());
        assertEquals(b, other.at("/0/id").asString());
        assertEquals(2, other.at("/0/items").size());
        var lisaPersonal = JsonInput.JSON.readTree(call(s.mvc,s.lisa,get(ITEMS),200).getContentAsByteArray());
        assertEquals(1.5, lisaPersonal.at("/0/quantity").asDouble());
        assertEquals(3, JsonInput.JSON.readTree(call(s.mvc,s.alex,get(SHARED,s.house),200).getContentAsByteArray()).size());
        call(s.mvc,s.alex,mark(s,a,tea,"1"),409);
        UUID withdrawal = UUID.randomUUID();
        call(s.mvc,s.lisa,delete(SHARING,s.house,milk).header("Idempotency-Key",withdrawal),204);
        call(s.mvc,s.lisa,delete(SHARING,s.house,milk).header("Idempotency-Key",withdrawal),204);
        var split = JsonInput.JSON.readTree(call(s.mvc,s.lisa,get(ITEMS),200).getContentAsByteArray());
        assertEquals(2, split.size());
        for (var row : split) {
            if (row.has("householdId")) {
                assertEquals(milk, row.required("id").asString());
                assertEquals(1.0, row.required("quantity").asDouble());
            } else assertEquals(0.5, row.required("quantity").asDouble());
        }
        call(s.mvc,s.lisa,delete(SHARING,s.house,milk),409);
        call(s.mvc,s.lisa,mark(s,b,milk,"0"),200);
        call(s.mvc,s.lisa,delete(SHARING,s.house,milk).header("Idempotency-Key",withdrawal),204);
        var afterRetry = JsonInput.JSON.readTree(call(s.mvc,s.lisa,get(ITEMS),200).getContentAsByteArray());
        assertEquals(split, afterRetry);
    }

    @Test void failedCompletionRollsBackListAndCartBeforeRetry() throws Exception {
        var s = shoppers();
        String item = item(s,s.alex,"Brot",1), trip = trip(s,s.alex);
        call(s.mvc,s.alex,mark(s,trip,item,"1"),200);
        db.execute("ALTER TABLE shopping_trip ADD CONSTRAINT test_cart_commit CHECK (id <> '" + UUID.fromString(trip) + "' OR status <> 'COMPLETED')");
        try {
            call(s.mvc,s.alex,post(FINISH,s.house,trip).content(confirm(1,item,"1")),503);
        } finally { db.execute("ALTER TABLE shopping_trip DROP CONSTRAINT test_cart_commit"); }
        assertEquals(1, JsonInput.JSON.readTree(call(s.mvc,s.alex,get(ITEMS),200).getContentAsByteArray()).size());
        var current = call(s.mvc,s.alex,get(TRIPS + "/{tripId}",s.house,trip),200);
        assertEquals(1, JsonInput.JSON.readTree(current.getContentAsByteArray()).required("items").size());
        call(s.mvc,s.alex,post(FINISH,s.house,trip).content(confirm(1,item,"1")),200);
        assertEquals(0, JsonInput.JSON.readTree(call(s.mvc,s.alex,get(ITEMS),200).getContentAsByteArray()).size());
    }

    @Test void personalAndHouseholdProjectionsKeepOwnershipAndNotesSeparate() throws Exception {
        var mvc = MockMvcBuilders.webAppContextSetup(context).build();
        String alex = login(mvc, "Alex"), lisa = login(mvc, "Lisa"), outsider = login(mvc, "Extern");
        String house = id(call(mvc, alex, post("/api/v1/me/household").header("Idempotency-Key", UUID.randomUUID())
                .content("{\"name\":\"Zuhause\"}"), 201));
        String lisaId = id(call(mvc, lisa, get("/api/v1/session"), 200));
        UUID membership = UUID.randomUUID();
        db.update("INSERT INTO household_member(membership_id,user_id,household_id,role,personal_name) VALUES (?,?,?,'MEMBER','Unsere WG')", membership,
                UUID.fromString(lisaId), UUID.fromString(house));
        String coffee = id(call(mvc, alex, post(ITEMS).content(COFFEE), 201));
        String milk = id(call(mvc, lisa, post(ITEMS).content("""
                {"name":"Milch","quantity":1,"unit":"Liter","privateNote":"Nur für Lisa"}
                """), 201));

        call(mvc, outsider, get(SHARED, house), 404);
        call(mvc, outsider, put(SHARING, house, milk), 404);
        call(mvc, alex, put(SHARING, house, milk), 404);
        for (int i = 0; i < 2; i++)
            OpenApiResponse.assertMatches(SHARING, "put", call(mvc, lisa, put(SHARING, house, milk), 204));
        var alexList = call(mvc, alex, get(SHARED, house), 200);
        OpenApiResponse.assertMatches(SHARED, "get", alexList);
        var sharedMilk = JsonInput.JSON.readTree(alexList.getContentAsByteArray()).required(0);
        assertEquals(milk, sharedMilk.required("id").asString());
        assertEquals(membership.toString(), sharedMilk.required("membershipId").asString());
        var positions = call(mvc, lisa, get(POSITIONS, house), 200);
        OpenApiResponse.assertMatches(POSITIONS, "get", positions);
        assertEquals(membership.toString(), JsonInput.JSON.readTree(positions.getContentAsByteArray())
                .required(0).required("shares").required(0).required("membershipId").asString());
        assertEquals("Lisa", sharedMilk.required("ownerName").asString());
        assertEquals("MEMBER", sharedMilk.required("recipient").asString());
        assertFalse(alexList.getContentAsString().contains("privateNote"));
        assertFalse(alexList.getContentAsString().contains("Nur für Lisa"));
        assertFalse(alexList.getContentAsString().contains(coffee));
        var ownList = call(mvc, lisa, get(ITEMS), 200);
        OpenApiResponse.assertMatches(ITEMS, "get", ownList);
        var ownMilk = JsonInput.JSON.readTree(ownList.getContentAsByteArray()).required(0);
        assertEquals(house, ownMilk.required("householdId").asString());
        assertEquals("Unsere WG", ownMilk.required("householdName").asString());
        assertEquals("Nur für Lisa", ownMilk.required("privateNote").asString());

        String bread = "{\"name\":\"Brot\",\"quantity\":1,\"unit\":\"Stück\",\"recipient\":\"SELF\"}";
        String key = UUID.randomUUID().toString();
        var added = call(mvc, alex, post(SHARED, house).header("Idempotency-Key", key).content(bread), 201);
        OpenApiResponse.assertMatches(SHARED, "post", added);
        String breadId = id(added);
        var replay = call(mvc, alex, post(SHARED, house).header("Idempotency-Key", key).content(bread), 200);
        assertEquals(breadId, id(replay));
        String all = bread.replace("Brot", "Reis").replace("SELF", "ALL");
        call(mvc, alex, post(SHARED, house).header("Idempotency-Key", key).content(all), 409);
        call(mvc, outsider, post(SHARED, house).header("Idempotency-Key", key).content(all), 404);
        var common = call(mvc, lisa, post(SHARED, house).header("Idempotency-Key", key).content(all), 201);
        OpenApiResponse.assertMatches(SHARED, "post", common);
        assertTrue(JsonInput.JSON.readTree(common.getContentAsByteArray()).required("membershipId").isNull());
        assertTrue(JsonInput.JSON.readTree(common.getContentAsByteArray()).required("ownerName").isNull());
        assertEquals("ALL", JsonInput.JSON.readTree(common.getContentAsByteArray()).required("recipient").asString());
        call(mvc, lisa, delete(SHARING, house, id(common)), 404);
        call(mvc, lisa, delete(SHARING, house, breadId), 404);
        for (int i = 0; i < 2; i++)
            OpenApiResponse.assertMatches(SHARING, "delete", call(mvc, lisa, delete(SHARING, house, milk), 204));
        var privateAgain = JsonInput.JSON.readTree(call(mvc, lisa, get(ITEMS), 200).getContentAsByteArray());
        assertEquals(1, privateAgain.size());
        assertEquals(milk, privateAgain.required(0).required("id").asString());
        assertFalse(privateAgain.required(0).has("householdId"));
        assertEquals("Nur für Lisa", privateAgain.required(0).required("privateNote").asString());
        var alexPersonal = call(mvc, alex, get(ITEMS), 200).getContentAsString();
        assertTrue(alexPersonal.contains(breadId));
        assertTrue(alexPersonal.contains(coffee));
        assertFalse(alexPersonal.contains(milk));
        assertFalse(alexPersonal.contains(id(common)));
        var remaining = call(mvc, lisa, get(SHARED, house), 200).getContentAsString();
        assertFalse(remaining.contains(milk));
        assertTrue(remaining.contains(breadId));
        assertTrue(remaining.contains(id(common)));
    }

    @Test void existingPrivateItemsKeepIdempotencyAcrossSchemaUpgrade() throws Exception {
        var mvc = MockMvcBuilders.webAppContextSetup(context).build();
        String actor = login(mvc, "Migration");
        UUID user = UUID.fromString(id(call(mvc, actor, get("/api/v1/session"), 200)));
        UUID original = UUID.randomUUID(), key = UUID.randomUUID();
        db.update("""
                INSERT INTO private_list_item(id,owner_id,creation_key,name,quantity,unit,private_note,created_at)
                VALUES (?,?,?,'Kaffee',0.5,'kg','Nur für Alex',CURRENT_TIMESTAMP)
                """, original, user, key);
        var schema = new org.springframework.jdbc.datasource.init.ResourceDatabasePopulator(
                new org.springframework.core.io.ClassPathResource("schema.sql"));
        schema.execute(db.getDataSource());
        schema.execute(db.getDataSource());
        assertEquals(user,db.queryForObject("SELECT created_by FROM private_list_item WHERE id=?",UUID.class,original));
        assertEquals(original.toString(), id(call(mvc, actor, post(ITEMS)
                .header("Idempotency-Key", key).content(COFFEE), 200)));
    }

    @Test void sameNameRequiresAChoiceAndKeepsIndividualSharesThroughRenameAndCorrection() throws Exception {
        var s = shoppers();
        String alexItem = item(s,s.alex,"Glas",1);
        String lisaItem = id(call(s.mvc,s.lisa,post(ITEMS).content("""
                {"name":"glas","unit":"Stück","quantity":1,"privateNote":"Lisas Einkauf"}
                """),201));
        var original = call(s.mvc,s.alex,get(POSITIONS,s.house),200);
        OpenApiResponse.assertMatches(POSITIONS,"get",original);
        String position = JsonInput.JSON.readTree(original.getContentAsByteArray()).at("/0/id").asString();
        String combine = "{\"placement\":\"COMBINE\",\"positionId\":\"" + position + "\"}";
        var pending = call(s.mvc,s.lisa,put(SHARING,s.house,lisaItem),409);
        OpenApiResponse.assertMatches(SHARING,"put",pending);
        assertEquals("MATCH_FOUND",JsonInput.JSON.readTree(pending.getContentAsByteArray()).required("code").asString());
        assertEquals(original.getContentAsString(),call(s.mvc,s.alex,get(POSITIONS,s.house),200).getContentAsString());
        assertFalse(call(s.mvc,s.lisa,get(ITEMS),200).getContentAsString().contains("householdId"));
        call(s.mvc,s.lisa,put(SHARING,s.house,lisaItem).content(combine),204);
        call(s.mvc,s.lisa,put(SHARING,s.house,lisaItem).content(combine),204);
        var together = JsonInput.JSON.readTree(call(s.mvc,s.alex,get(POSITIONS,s.house),200).getContentAsByteArray());
        assertEquals(1,together.size());
        assertEquals(2,together.at("/0/quantity").asInt());
        assertEquals(2,together.at("/0/shares").size());
        assertFalse(together.toString().contains("Lisas Einkauf"));

        String common = "{\"name\":\"Glas\",\"quantity\":1,\"unit\":\"Stück\",\"recipient\":\"ALL\"";
        String commonKey = UUID.randomUUID().toString();
        call(s.mvc,s.alex,post(SHARED,s.house).header("Idempotency-Key",commonKey).content(common+"}"),409);
        String separate = common+",\"placement\":\"SEPARATE\"}";
        String commonItem = id(call(s.mvc,s.alex,post(SHARED,s.house).header("Idempotency-Key",commonKey).content(separate),201));
        assertEquals(commonItem,id(call(s.mvc,s.alex,post(SHARED,s.house).header("Idempotency-Key",commonKey).content(separate),200)));
        assertEquals(2,JsonInput.JSON.readTree(call(s.mvc,s.alex,get(POSITIONS,s.house),200).getContentAsByteArray()).size());
        call(s.mvc,s.lisa,patch(POSITIONS+"/{positionId}",s.house,position).content("{\"name\":\"Konservenglas\"}"),204);
        assertTrue(call(s.mvc,s.alex,get(ITEMS),200).getContentAsString().contains("Konservenglas"));
        call(s.mvc,s.alex,put(OWN_QUANTITY,s.house,lisaItem).content("{\"quantity\":1}"),204);
        call(s.mvc,s.lisa,put(OWN_QUANTITY,s.house,commonItem).content("{\"quantity\":1}"),204);
        call(s.mvc,s.lisa,put(OWN_QUANTITY,s.house,lisaItem).content("{\"quantity\":0}"),204);
        var afterLisa = call(s.mvc,s.alex,get(POSITIONS,s.house),200).getContentAsString();
        assertTrue(afterLisa.contains(alexItem));
        assertTrue(afterLisa.contains(commonItem));
        assertFalse(afterLisa.contains(lisaItem));
        String trip = trip(s,s.alex);
        call(s.mvc,s.alex,mark(s,trip,alexItem,"0.5"),200);
        call(s.mvc,s.alex,put(OWN_QUANTITY,s.house,alexItem).content("{\"quantity\":0}"),204);
        var half = JsonInput.JSON.readTree(call(s.mvc,s.alex,get(ITEMS),200).getContentAsByteArray());
        assertEquals(0.5,half.at("/0/quantity").asDouble());
        call(s.mvc,s.alex,post(FINISH,s.house,trip).content(confirm(1,alexItem,"0.5")),200);
        var last = JsonInput.JSON.readTree(call(s.mvc,s.alex,get(POSITIONS,s.house),200).getContentAsByteArray());
        assertEquals(1,last.size());
        assertEquals("Glas",last.at("/0/name").asString());
        assertEquals(commonItem,last.at("/0/shares/0/id").asString());
    }

    @Test void creatorCannotEditAssignedShareOrDeleteMixedPositionAndCheckedAmountsSurvive() throws Exception {
        var s = shoppers();
        String writer = login(s.mvc,"Erfasser");
        UUID actor = UUID.fromString(id(call(s.mvc,writer,get("/api/v1/session"),200)));
        db.update("INSERT INTO household_member(user_id,household_id,role) VALUES (?,?,'MEMBER')",actor,UUID.fromString(s.house));
        String details = "/api/v1/me/household/details";
        String member = JsonInput.JSON.readTree(call(s.mvc,s.lisa,get(details),200).getContentAsByteArray()).required("membershipId").asString();
        String own = item(s,writer,"Glas",1);
        String position = JsonInput.JSON.readTree(call(s.mvc,writer,get(POSITIONS,s.house),200)
                .getContentAsByteArray()).at("/0/id").asString();
        var input = JsonInput.JSON.createObjectNode().put("name","Glas").put("unit","Stück").put("quantity",1)
                .put("placement","COMBINE").put("positionId",position).put("recipient","MEMBER").put("membershipId",member);
        UUID key = UUID.randomUUID();
        String assigned = id(call(s.mvc,writer,post(SHARED,s.house).header("Idempotency-Key",key).content(input.toString()),201));
        assertEquals(assigned,id(call(s.mvc,writer,post(SHARED,s.house).header("Idempotency-Key",key).content(input.toString()),200)));
        assertEquals(actor,db.queryForObject("SELECT created_by FROM private_list_item WHERE id=?",UUID.class,UUID.fromString(assigned)));
        assertTrue(call(s.mvc,s.lisa,get(ITEMS),200).getContentAsString().contains(assigned));
        assertFalse(call(s.mvc,writer,get(ITEMS),200).getContentAsString().contains(assigned));
        assertFalse(call(s.mvc,s.alex,get(ITEMS),200).getContentAsString().contains(assigned));
        input.put("membershipId",UUID.randomUUID().toString());
        call(s.mvc,writer,post(SHARED,s.house).header("Idempotency-Key",UUID.randomUUID()).content(input.toString()),404);
        input.remove("membershipId");
        call(s.mvc,writer,post(SHARED,s.house).header("Idempotency-Key",UUID.randomUUID()).content(input.toString()),400);
        input.put("recipient","ALL");
        call(s.mvc,writer,post(SHARED,s.house).header("Idempotency-Key",key).content(input.toString()),409);
        String common = id(call(s.mvc,writer,post(SHARED,s.house).header("Idempotency-Key",UUID.randomUUID()).content(input.toString()),201));
        String before = call(s.mvc,writer,get(POSITIONS,s.house),200).getContentAsString();
        call(s.mvc,writer,put(OWN_QUANTITY,s.house,assigned).content("{\"quantity\":0}"),404);
        call(s.mvc,writer,delete(POSITIONS+"/{positionId}",s.house,position),404);
        assertEquals(before,call(s.mvc,writer,get(POSITIONS,s.house),200).getContentAsString());
        call(s.mvc,writer,put(OWN_QUANTITY,s.house,own).content("{\"quantity\":0}"),204);
        call(s.mvc,s.lisa,put(OWN_QUANTITY,s.house,common).content("{\"quantity\":2}"),204);
        call(s.mvc,writer,put(OWN_QUANTITY,s.house,common).content("{\"quantity\":0}"),204);
        call(s.mvc,s.lisa,put(OWN_QUANTITY,s.house,assigned).content("{\"quantity\":2}"),204);
        call(s.mvc,s.alex,put(OWN_QUANTITY,s.house,assigned).content("{\"quantity\":3}"),204);
        String trip = trip(s,s.lisa);
        call(s.mvc,s.lisa,mark(s,trip,assigned,"1"),200);
        OpenApiResponse.assertMatches(POSITIONS+"/{positionId}","delete",call(s.mvc,s.alex,delete(POSITIONS+"/{positionId}",s.house,position),204));
        var last = JsonInput.JSON.readTree(call(s.mvc,s.lisa,get(POSITIONS,s.house),200).getContentAsByteArray());
        assertEquals(1,last.at("/0/quantity").asInt());
        assertEquals(assigned,last.at("/0/shares/0/id").asString());
        call(s.mvc,s.lisa,post(FINISH,s.house,trip).content(confirm(1,assigned,"1")),200);
        assertEquals("[]",call(s.mvc,s.lisa,get(POSITIONS,s.house),200).getContentAsString());
    }

    @Test void explicitGroupCreationReplaysOriginalIntentAfterRenameAndQuantityChange() throws Exception {
        var s = shoppers();
        item(s, s.alex, "Glas", 1);
        String position = JsonInput.JSON.readTree(call(s.mvc, s.lisa, get(POSITIONS, s.house), 200)
                .getContentAsByteArray()).at("/0/id").asString();
        var draft = JsonInput.JSON.readTree("""
                {"name":"glas","unit":"Stück","quantity":2,"recipient":"SELF"}
                """).asObject();
        UUID key = UUID.randomUUID();
        call(s.mvc, s.lisa, post(SHARED, s.house).header("Idempotency-Key", key).content(draft.toString()), 409);
        draft.put("placement", "COMBINE").put("positionId", UUID.randomUUID().toString());
        var stale = call(s.mvc, s.lisa, post(SHARED, s.house).header("Idempotency-Key", key).content(draft.toString()), 409);
        assertEquals("POSITION_CHANGED", JsonInput.JSON.readTree(stale.getContentAsByteArray()).required("code").asString());
        draft.put("positionId", position);
        String item = id(call(s.mvc, s.lisa, post(SHARED, s.house).header("Idempotency-Key", key).content(draft.toString()), 201));
        call(s.mvc, s.alex, patch(POSITIONS + "/{positionId}", s.house, position).content("{\"name\":\"Trinkglas\"}"), 204);
        call(s.mvc, s.lisa, put(OWN_QUANTITY, s.house, item).content("{\"quantity\":3}"), 204);
        var replay = JsonInput.JSON.readTree(call(s.mvc, s.lisa, post(SHARED, s.house).header("Idempotency-Key", key)
                .content(draft.toString()), 200).getContentAsByteArray());
        assertEquals(item, replay.required("id").asString());
        assertEquals("Trinkglas", replay.required("name").asString());
        assertEquals(3, replay.required("quantity").asInt());
        draft.put("quantity", 5);
        call(s.mvc, s.lisa, post(SHARED, s.house).header("Idempotency-Key", key).content(draft.toString()), 409);
        var groups = JsonInput.JSON.readTree(call(s.mvc, s.alex, get(POSITIONS, s.house), 200).getContentAsByteArray());
        assertEquals(1, groups.size());
        assertEquals(4, groups.at("/0/quantity").asInt());
        assertEquals(2, groups.at("/0/shares").size());
    }

    @Test void delayedReservationsAfterRemovalOrDissolutionNeverReopenMembershipsOrTrips() throws Exception {
        var s = shoppers();
        String item = item(s, s.lisa, "Glas", 2);
        String trip = trip(s, s.lisa);
        String details = "/api/v1/me/household/details";
        String membership = JsonInput.JSON.readTree(call(s.mvc, s.lisa, get(details), 200).getContentAsByteArray())
                .required("membershipId").asString();
        call(s.mvc, s.alex, delete("/api/v1/me/household/members/{membership}", membership), 204);
        call(s.mvc, s.lisa, mark(s, trip, item, "1"), 404);
        call(s.mvc, s.lisa, put(OWN_QUANTITY, s.house, item).content("{\"quantity\":7}"), 404);
        call(s.mvc, s.lisa, post(FINISH, s.house, trip).content(confirm(0, item, "1")), 404);
        call(s.mvc, s.lisa, get(details), 403);
        assertEquals("CANCELLED", db.queryForObject("SELECT status FROM shopping_trip WHERE id=?", String.class, UUID.fromString(trip)));
        var remaining = JsonInput.JSON.readTree(call(s.mvc, s.alex, get(POSITIONS, s.house), 200).getContentAsByteArray());
        assertEquals(2, remaining.at("/0/quantity").asInt());
        var copied = JsonInput.JSON.readTree(call(s.mvc, s.lisa, get(ITEMS), 200).getContentAsByteArray());
        assertEquals(1, copied.size());
        assertEquals(2, copied.at("/0/quantity").asInt());

        String adminTrip = trip(s, s.alex);
        String dissolve = "/api/v1/me/household/dissolution";
        var preview = JsonInput.JSON.readTree(call(s.mvc, s.alex, get(dissolve), 200).getContentAsByteArray());
        var decision = JsonInput.JSON.createObjectNode().put("id", s.house)
                .put("version", preview.required("version").asString()).put("confirm", true);
        call(s.mvc, s.alex, post(dissolve).content(decision.toString()), 204);
        call(s.mvc, s.alex, mark(s, adminTrip, item, "2"), 404);
        call(s.mvc, s.alex, put(OWN_QUANTITY, s.house, item).content("{\"quantity\":8}"), 404);
        call(s.mvc, s.alex, post(FINISH, s.house, adminTrip).content(confirm(0, item, "2")), 404);
        call(s.mvc, s.alex, get(details), 403);
        assertEquals(0, db.queryForObject("SELECT count(*) FROM household WHERE id=?", Integer.class, UUID.fromString(s.house)));
        assertEquals(0, db.queryForObject("SELECT count(*) FROM shopping_trip WHERE household_id=?", Integer.class, UUID.fromString(s.house)));
        var personal = JsonInput.JSON.readTree(call(s.mvc, s.alex, get(ITEMS), 200).getContentAsByteArray());
        assertEquals(item, personal.at("/0/id").asString());
        assertEquals(2, personal.at("/0/quantity").asInt());
    }

    @Test void duplicateMarksCarryANoticeAndClosedTripsRejectDelayedChanges() throws Exception {
        var s = shoppers();
        String item = item(s, s.alex, "Glas", 1), a = trip(s, s.alex), b = trip(s, s.lisa);
        var mark = call(s.mvc, s.alex, mark(s, a, item, "1"), 200);
        assertFalse(JsonInput.JSON.readTree(mark.getContentAsByteArray()).has("notice"));
        var retry = call(s.mvc, s.alex, put(MARK, s.house, a, item).content("{\"quantity\":1,\"version\":0}"), 200);
        OpenApiResponse.assertMatches(MARK, "put", retry);
        var alreadyMarked = JsonInput.JSON.readTree(retry.getContentAsByteArray());
        assertEquals("ALREADY_MARKED", alreadyMarked.required("notice").asString());
        assertEquals(1, alreadyMarked.required("version").asInt());
        assertEquals(1, alreadyMarked.at("/items/0/quantity").asInt());
        var unavailable = call(s.mvc, s.lisa, mark(s, b, item, "1"), 409);
        assertEquals("QUANTITY_UNAVAILABLE", JsonInput.JSON.readTree(unavailable.getContentAsByteArray()).required("code").asString());
        String confirmed = confirm(1, item, "0.5");
        var receipt = call(s.mvc, s.alex, post(FINISH, s.house, a).content(confirmed), 200);
        var late = call(s.mvc, s.alex, mark(s, a, item, "0"), 409);
        assertEquals("TRIP_CLOSED", JsonInput.JSON.readTree(late.getContentAsByteArray()).required("code").asString());
        call(s.mvc, s.alex, post(FINISH, s.house, a).content(confirm(1, item, "1")), 409);
        assertEquals(receipt.getContentAsString(), call(s.mvc, s.alex, post(FINISH, s.house, a).content(confirmed), 200).getContentAsString());
        assertEquals(0.5, JsonInput.JSON.readTree(call(s.mvc, s.alex, get(POSITIONS, s.house), 200)
                .getContentAsByteArray()).at("/0/quantity").asDouble());
    }

    @Test void shoppingWithoutAHouseholdKeepsItemsAndNotesPrivate() throws Exception {
        var mvc = MockMvcBuilders.webAppContextSetup(context).build();
        String alex = login(mvc, "list-alex"), lisa = login(mvc, "list-lisa");
        String key = UUID.randomUUID().toString();
        mvc.perform(get(ITEMS).secure(true)).andExpect(status().isUnauthorized());
        mvc.perform(get(ITEMS).secure(true).header("Authorization", alex))
                .andExpect(status().isOk()).andExpect(content().json("[]"));
        var added = mvc.perform(post(ITEMS).secure(true).header("Authorization", alex).header("Idempotency-Key", key)
                        .contentType("application/json").content(COFFEE))
                .andExpect(status().isCreated()).andExpect(jsonPath("$.name").value("Kaffee"))
                .andExpect(jsonPath("$.quantity").value(0.5)).andExpect(jsonPath("$.unit").value("kg"))
                .andExpect(jsonPath("$.privateNote").value("Nur für Alex")).andReturn().getResponse();
        OpenApiResponse.assertMatches(ITEMS, "post", added);
        String itemId = JsonInput.JSON.readTree(added.getContentAsByteArray()).required("id").asString();
        mvc.perform(post(ITEMS).secure(true).header("Authorization", alex).header("Idempotency-Key", key)
                        .contentType("application/json").content(COFFEE))
                .andExpect(status().isOk()).andExpect(jsonPath("$.id").value(itemId));
        mvc.perform(post(ITEMS).secure(true).header("Authorization", alex).header("Idempotency-Key", key)
                        .contentType("application/json").content(COFFEE.replace("Kaffee", "Tee")))
                .andExpect(status().isConflict()).andExpect(jsonPath("$.code").value("KEY_REUSED"));
        var listed = mvc.perform(get(ITEMS).secure(true).header("Authorization", alex))
                .andExpect(status().isOk()).andExpect(jsonPath("$.length()").value(1)).andExpect(jsonPath("$[0].id").value(itemId))
                .andReturn().getResponse();
        OpenApiResponse.assertMatches(ITEMS, "get", listed);
        mvc.perform(get(ITEMS).secure(true).header("Authorization", lisa))
                .andExpect(status().isOk()).andExpect(content().json("[]"));
        var session = mvc.perform(get("/api/v1/session").secure(true).header("Authorization", alex))
                .andExpect(status().isOk()).andReturn().getResponse();
        String alexId = JsonInput.JSON.readTree(session.getContentAsByteArray()).required("id").asString();
        var forged = JsonInput.JSON.readTree(COFFEE).asObject().put("ownerId", alexId);
        mvc.perform(post(ITEMS).secure(true).header("Authorization", lisa)
                        .contentType("application/json").content(forged.toString())).andExpect(status().isBadRequest());
        mvc.perform(post(ITEMS).secure(true).header("Authorization", lisa).header("Idempotency-Key", key)
                        .contentType("application/json").content(COFFEE.replace("Kaffee", "Tee").replace("Alex", "Lisa")))
                .andExpect(status().isCreated()).andExpect(jsonPath("$.name").value("Tee"));
        var household = mvc.perform(post("/api/v1/me/household").secure(true).header("Authorization", lisa)
                        .header("Idempotency-Key", UUID.randomUUID().toString()).contentType("application/json")
                        .content("{\"name\":\"Zuhause\"}"))
                .andExpect(status().isCreated()).andReturn().getResponse();
        // Der Beitrittsweg wird in #77 geprüft. Hier zählt die Lesesicht nach dem Beitritt.
        var householdId = JsonInput.JSON.readTree(household.getContentAsByteArray()).required("id").asString();
        db.update("INSERT INTO household_member(user_id,household_id,role) VALUES (?,?,'MEMBER')",
                UUID.fromString(alexId), UUID.fromString(householdId));
        mvc.perform(get(ITEMS).secure(true).header("Authorization", lisa))
                .andExpect(status().isOk()).andExpect(jsonPath("$.length()").value(1))
                .andExpect(jsonPath("$[0].name").value("Tee")).andExpect(jsonPath("$[0].privateNote").value("Nur für Lisa"));
        mvc.perform(get(ITEMS).secure(true).header("Authorization", alex))
                .andExpect(status().isOk()).andExpect(jsonPath("$.length()").value(1)).andExpect(jsonPath("$[0].id").value(itemId));
        assertEquals(1, db.queryForObject("SELECT count(*) FROM private_list_item WHERE id=?",
                Integer.class, UUID.fromString(itemId)));
    }
}
