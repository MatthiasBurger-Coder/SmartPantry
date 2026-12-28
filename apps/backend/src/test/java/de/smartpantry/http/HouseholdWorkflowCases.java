package de.smartpantry.http;

import de.smartpantry.registration.Registration;
import java.util.List;
import java.util.Locale;
import java.util.UUID;
import java.util.concurrent.*;
import java.util.stream.Stream;
import org.junit.jupiter.api.Test;
import org.junit.jupiter.api.extension.ExtendWith;
import org.springframework.boot.test.system.CapturedOutput;
import org.springframework.boot.test.system.OutputCaptureExtension;
import org.springframework.mock.web.MockHttpServletResponse;
import org.springframework.test.web.servlet.request.MockHttpServletRequestBuilder;
import tools.jackson.databind.JsonNode;

import static org.junit.jupiter.api.Assertions.*;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.*;

abstract class HouseholdWorkflowCases extends AccountPostgresCases {
    private static final String HOME = "/api/v1/me/household";
    private static final String DETAILS = HOME + "/details";
    private static final String INVITES = HOME + "/invitations";
    private static final String PREVIEW = "/api/v1/invitations/preview";
    private static final String ACCEPT = "/api/v1/invitations/accept";
    private static final String DISSOLVE = HOME + "/dissolution";

    record Actor(UUID id, String email, String session) {}
    record Link(String id, String token) {}

    private Actor account(String name) throws Exception {
        String email = name.toLowerCase(Locale.ROOT) + "@example.invalid";
        var id = registration.register(new Registration.Request(name,email,PASS,true,null,null,null,null,null,null,null));
        db.update("UPDATE user_account SET email_verified=TRUE WHERE id=?", id);
        db.update("UPDATE user_credentials SET status='ACTIVE' WHERE user_id=?", id);
        return new Actor(id, email, session(email));
    }

    private String session(String email) throws Exception {
        return "Bearer " + JsonInput.JSON.readTree(call(nativeLogin().content(LOGIN.replace(EMAIL,email)),200)
                .getContentAsByteArray()).required("token").asString();
    }

    private JsonNode json(MockHttpServletRequestBuilder request, String actor, int status, String path) throws Exception {
        var result = mvc.perform(request.header("Authorization",actor).secure(true).contentType("application/json")).andReturn();
        assertEquals(status, result.getResponse().getStatus());
        OpenApiResponse.assertMatches(path, result.getRequest().getMethod().toLowerCase(Locale.ROOT), result.getResponse());
        byte[] content = result.getResponse().getContentAsByteArray();
        return content.length == 0 ? null : JsonInput.JSON.readTree(content);
    }

    private MockHttpServletRequestBuilder founding(String name) {
        return post(HOME).header("Idempotency-Key", UUID.randomUUID().toString())
                .content(JsonInput.JSON.createObjectNode().put("name", name).toString());
    }

    private String found(Actor admin, String name) throws Exception {
        return json(founding(name), admin.session(), 201, HOME).required("id").asString();
    }

    private Link link(JsonNode created) {
        return new Link(created.requiredAt("/invitation/id").asString(), created.required("linkPath").asString().split("#")[1]);
    }

    private Link send(Actor admin, Actor recipient) throws Exception {
        return link(json(post(INVITES).header("Idempotency-Key", UUID.randomUUID().toString())
                .content(JsonInput.JSON.createObjectNode().put("email",recipient.email()).toString()), admin.session(),201,INVITES));
    }

    private MockHttpServletRequestBuilder use(String endpoint, Link link) {
        return post(endpoint).content(JsonInput.JSON.createObjectNode().put("token",link.token()).toString());
    }

    private String join(Actor admin, Actor member) throws Exception {
        json(use(ACCEPT,send(admin, member)),member.session(),200,ACCEPT);
        return json(get(DETAILS),member.session(),200,DETAILS).required("membershipId").asString();
    }

    @Test
    @ExtendWith(OutputCaptureExtension.class)
    void invitationRequestsKeepRecipientsAndLinkSecretsOutOfApplicationLogs(CapturedOutput output) throws Exception {
        Actor alex = account("LogAdmin"), lisa = account("LogRecipient");
        found(alex, "Logprüfung");
        Link link = send(alex, lisa);
        json(get(INVITES), alex.session(), 200, INVITES);
        json(use(PREVIEW,link), alex.session(), 403, PREVIEW);
        json(use(PREVIEW,link), lisa.session(), 200, PREVIEW);
        json(use(ACCEPT,link), lisa.session(), 200, ACCEPT);
        String logs = output.getAll();
        assertFalse(logs.contains(lisa.email()), "Empfängeradresse in der Anwendungsausgabe");
        assertFalse(logs.contains(link.token()), "Einladungsgeheimnis in der Anwendungsausgabe");
    }

    @Test void invitationReplacementChangesRecipientAndInvalidatesOnlyTheOldLink() throws Exception {
        Actor alex = account("Alex"), lisa = account("Lisa"), bea = account("Bea");
        found(alex,"Zuhause");
        var previous = send(alex, lisa);
        var independent = send(alex, lisa);
        var key = UUID.randomUUID().toString();
        var path = INVITES + "/" + previous.id();
        var operation = INVITES + "/{invitationId}";
        String body = JsonInput.JSON.createObjectNode().put("email", bea.email()).toString();
        json(patch(path).header("Idempotency-Key",key).content(body),lisa.session(),403,operation);
        var replacement = link(json(patch(path).header("Idempotency-Key",key).content(body),alex.session(),201,operation));
        assertEquals(replacement.id(),json(patch(path).header("Idempotency-Key",key).content(body),alex.session(),200,operation)
                .required("id").asString());
        json(use(PREVIEW,previous),lisa.session(),410,PREVIEW);
        json(use(PREVIEW,replacement),lisa.session(),403,PREVIEW);
        var preview = json(use(PREVIEW,replacement),bea.session(),200,PREVIEW);
        assertEquals("Zuhause", preview.required("householdName").asString());
        assertEquals("Alex", preview.required("inviterDisplayName").asString());
        json(get(HOME),bea.session(),204,HOME);
        json(use(ACCEPT,independent),lisa.session(),200,ACCEPT);
        json(use(ACCEPT,replacement),bea.session(),200,ACCEPT);
    }

    @Test void householdNamesAndMembersRespectEachMembership() throws Exception {
        Actor alex = account("Alex"), lisa = account("Lisa"), bea = account("Bea");
        found(alex,"Zuhause");
        String lisaMembership = join(alex,lisa);
        json(get(DETAILS),bea.session(),403,DETAILS);
        json(patch(HOME).content("{\"name\":\"Fremd\"}"),lisa.session(),403,HOME);
        var personal = json(patch(HOME).content("{\"personalName\":\"Meine Wohnung\"}"),lisa.session(),200,HOME);
        assertEquals(lisaMembership,personal.required("membershipId").asString());
        assertEquals(2,personal.required("members").size());
        assertEquals("Meine Wohnung",json(get(HOME),lisa.session(),200,HOME).required("name").asString());
        var renamed = json(patch(HOME).content("{\"name\":\"Am Markt\"}"),alex.session(),200,HOME);
        assertTrue(renamed.required("personalName").isNull());
        assertEquals("Meine Wohnung",json(get(HOME),lisa.session(),200,HOME).required("name").asString());
        json(patch(HOME).content("{\"personalName\":null}"),lisa.session(),200,HOME);
        assertEquals("Am Markt",json(get(HOME),lisa.session(),200,HOME).required("name").asString());
    }

    private List<MockHttpServletResponse> race(MockHttpServletRequestBuilder first, MockHttpServletRequestBuilder second)
            throws Exception {
        try (var pool = Executors.newFixedThreadPool(2)) {
            var start = new CyclicBarrier(2);
            var futures = Stream.of(first,second).map(request -> pool.submit(() -> {
                start.await(5,TimeUnit.SECONDS);
                return mvc.perform(request.secure(true).contentType("application/json")).andReturn().getResponse();
            })).toList();
            return List.of(futures.getFirst().get(15,TimeUnit.SECONDS),futures.getLast().get(15,TimeUnit.SECONDS));
        }
    }

    @Test void twoDevicesJoiningDifferentHouseholdsCannotSwitchOrDuplicateMembership() throws Exception {
        Actor alex=account("Alex"), bea=account("Bea"), lisa=account("Lisa");
        found(alex,"Erster"); found(bea,"Zweiter");
        var first=send(alex,lisa);
        var second=send(bea,lisa);
        var more=List.of(send(alex,lisa),send(bea,lisa));
        var responses=race(use(ACCEPT,first).header("Authorization",lisa.session()),
                use(ACCEPT,second).header("Authorization",session(lisa.email())));
        assertEquals(List.of(200,409),responses.stream().map(MockHttpServletResponse::getStatus).sorted().toList());
        int winner=responses.getFirst().getStatus()==200 ? 0 : 1;
        var won=List.of(first,second).get(winner);
        json(use(ACCEPT,won),lisa.session(),200,ACCEPT);
        json(use(PREVIEW,won),lisa.session(),410,PREVIEW);
        json(use(ACCEPT,more.get(winner)),lisa.session(),410,ACCEPT);
        json(use(PREVIEW,more.get(1-winner)),lisa.session(),200,PREVIEW);
        assertEquals(1,db.queryForObject("SELECT count(*) FROM household_member WHERE user_id=?", Integer.class,lisa.id()));
    }

    @Test void foundingAndAcceptingAnInvitationCompeteForTheSameMembership() throws Exception {
        Actor alex = account("Alex"), lisa = account("Lisa");
        found(alex,"Zuhause");
        var responses = race(founding("Nebenan").header("Authorization",lisa.session()),
                use(ACCEPT,send(alex,lisa)).header("Authorization",session(lisa.email())));
        var statuses = responses.stream().map(MockHttpServletResponse::getStatus).sorted().toList();
        assertTrue(statuses.equals(List.of(200,409)) || statuses.equals(List.of(201,409)),statuses::toString);
        assertEquals(1,db.queryForObject("SELECT count(*) FROM household_member WHERE user_id=?",Integer.class,lisa.id()));
        assertEquals(statuses.getFirst()==201 ? 2 : 1,db.queryForObject("SELECT count(*) FROM household",Integer.class));
    }

    @Test void acceptanceChecksTheExpirationAndConfirmedAddressAtMutationTime() throws Exception {
        Actor alex=account("Alex"), lisa=account("Lisa"), bea=account("Bea");
        found(alex,"Zuhause");
        Link link = send(alex,lisa);
        json(use(ACCEPT,link),bea.session(),403,ACCEPT);
        db.update("UPDATE user_account SET email_verified=FALSE WHERE id=?",lisa.id());
        json(use(ACCEPT,link),lisa.session(),401,ACCEPT);
        db.update("UPDATE user_account SET email_verified=TRUE WHERE id=?",lisa.id());
        clock.seconds=86399;
        String fresh = session(lisa.email());
        json(use(PREVIEW,link),fresh,200,PREVIEW);
        clock.seconds++;
        json(use(ACCEPT,link),fresh,410,ACCEPT);
        json(get(HOME),fresh,204,HOME);
    }

    @Test void removingAMemberTransfersOnlyOwnSharesAndCopiesThemOnceInPrivate() throws Exception {
        Actor alex=account("Alex"), lisa=account("Lisa"), bea=account("Bea");
        UUID household=UUID.fromString(found(alex,"Zuhause"));
        String oldMembership=join(alex,lisa);
        join(alex,bea);
        UUID share=sharedItem(household,lisa,"Milch");
        UUID otherShare=sharedItem(household,bea,"Brot");
        db.update("""
                INSERT INTO household_common_item(id,household_id,name,quantity,unit,created_at)
                VALUES(?,?,'Salz',1,'Dose',CURRENT_TIMESTAMP)
                """,UUID.randomUUID(),household);
        String removePath=HOME+"/members/"+oldMembership, operation=HOME+"/members/{id}";
        json(delete(removePath),bea.session(),403,operation);
        Link oldLink=send(alex,lisa);
        db.execute("ALTER TABLE private_list_item ADD CONSTRAINT test_copy_failure CHECK (household_id IS NOT NULL)");
        try {
            json(delete(removePath),alex.session(),503,operation);
        } finally {
            db.execute("ALTER TABLE private_list_item DROP CONSTRAINT test_copy_failure");
        }
        json(get(DETAILS),lisa.session(),200,DETAILS);
        json(delete(removePath),alex.session(),204,operation);
        json(delete(removePath),alex.session(),204,operation);
        json(get(DETAILS),lisa.session(),403,DETAILS);
        json(use(ACCEPT,oldLink),lisa.session(),410,ACCEPT);
        assertEquals(1,db.queryForObject("""
                SELECT count(*) FROM private_list_item WHERE owner_id=? AND household_id IS NULL
                AND name='Milch' AND quantity=2 AND private_note='persönlich'
                """,Integer.class,lisa.id()));
        assertEquals(1,db.queryForObject("""
                SELECT count(*) FROM private_list_item WHERE id=? AND owner_id=? AND household_id=?
                AND quantity=2 AND private_note IS NULL
                """,Integer.class,share,alex.id(),household));
        assertEquals(bea.id(),db.queryForObject("SELECT owner_id FROM private_list_item WHERE id=?",UUID.class,otherShare));
        assertEquals(1,db.queryForObject("SELECT count(*) FROM household_common_item WHERE household_id=?",Integer.class,household));
        String newMembership=join(alex,lisa);
        assertNotEquals(oldMembership,newMembership);
        json(delete(removePath),alex.session(),204,operation);
        assertEquals(newMembership,json(get(DETAILS),lisa.session(),200,DETAILS).required("membershipId").asString());
    }

    private UUID sharedItem(UUID household, Actor actor, String name) {
        UUID id=UUID.randomUUID();
        db.update("""
                INSERT INTO private_list_item(id,household_id,owner_id,name,quantity,unit,private_note,created_at)
                VALUES(?,?,?,?,2,'Stück','persönlich',CURRENT_TIMESTAMP)
                """,id,household,actor.id(),name);
        return id;
    }

    @Test void voluntaryDepartureKeepsTheSharedQuantityAndAllowsANewHousehold() throws Exception {
        Actor alex=account("Alex"), lisa=account("Lisa"), bea=account("Bea");
        UUID household=UUID.fromString(found(alex,"Zuhause"));
        found(bea,"Nebenan");
        String membership=join(alex,lisa);
        UUID share=sharedItem(household,lisa,"Brot");
        var target=send(bea,lisa);
        String admin=json(get(DETAILS),alex.session(),200,DETAILS).required("membershipId").asString();
        String operation=HOME+"/membership/{id}";
        json(delete(HOME+"/membership/"+admin),alex.session(),403,operation);
        json(delete(HOME+"/members/"+admin),alex.session(),403,HOME+"/members/{id}");
        json(use(ACCEPT,target),lisa.session(),409,ACCEPT);
        json(delete(HOME+"/membership/"+membership),lisa.session(),204,operation);
        assertEquals(alex.id(),db.queryForObject("SELECT owner_id FROM private_list_item WHERE id=?",UUID.class,share));
        assertEquals(0,db.queryForObject("SELECT count(*) FROM private_list_item WHERE owner_id=?",Integer.class,lisa.id()));
        json(use(ACCEPT,target),lisa.session(),200,ACCEPT);
        json(delete(HOME+"/membership/"+membership),lisa.session(),204,operation);
        assertEquals("Nebenan",json(get(HOME),lisa.session(),200,HOME).required("name").asString());
    }

    private MockHttpServletRequestBuilder confirm(JsonNode preview, boolean consent) {
        return post(DISSOLVE).content(JsonInput.JSON.createObjectNode()
                .put("id",preview.required("id").asString()).put("version",preview.required("version").asString())
                .put("confirm",consent).toString());
    }

    private UUID trip(UUID household, Actor shopper, UUID item, boolean open) {
        UUID id=UUID.randomUUID();
        db.update("INSERT INTO shopping_trip(id,household_id,shopper_id,status,open_slot) VALUES(?,?,?,?,?)",
                id,household,shopper.id(),open ? "OPEN" : "COMPLETED",open ? Boolean.TRUE : null);
        db.update("""
                INSERT INTO shopping_trip_item(trip_id,item_id,quantity,name,unit) VALUES(?,?,1,'Milch','Stück')
                """,id,item);
        return id;
    }

    @Test void dissolutionRequiresAFreshPreviewAndReturnsEachOwnShareExactlyOnce() throws Exception {
        Actor alex=account("Alex"), lisa=account("Lisa"), bea=account("Bea");
        UUID createKey=UUID.randomUUID();
        String founding="{\"name\":\"Zuhause\"}";
        UUID household=UUID.fromString(json(post(HOME).header("Idempotency-Key",createKey).content(founding),
                alex.session(),201,HOME).required("id").asString());
        join(alex,lisa);
        Link link=send(alex,bea);
        UUID alexItem=sharedItem(household,alex,"Mehl"), lisaItem=sharedItem(household,lisa,"Milch");
        sharedItem(null,lisa,"Privat");
        UUID archive=trip(household,alex,UUID.randomUUID(),false);
        db.update("INSERT INTO household_common_item VALUES(?,?,?,1,'Dose',CURRENT_TIMESTAMP)",
                UUID.randomUUID(),household,"Für alle");
        json(get(DISSOLVE),lisa.session(),403,DISSOLVE);
        JsonNode preview=json(get(DISSOLVE),alex.session(),200,DISSOLVE);
        assertEquals(2,preview.required("memberCount").asInt());
        assertEquals(2,preview.required("personalItemCount").asInt());
        assertEquals(1,preview.required("commonItemCount").asInt());
        assertEquals(0,preview.required("reservationCount").asInt());
        json(confirm(preview,true),lisa.session(),403,DISSOLVE);
        json(confirm(preview,false),alex.session(),400,DISSOLVE);
        db.update("UPDATE private_list_item SET quantity=3 WHERE id=?",lisaItem);
        assertEquals("DISSOLUTION_CHANGED",json(confirm(preview,true),alex.session(),409,DISSOLVE).required("code").asString());
        preview=json(get(DISSOLVE),alex.session(),200,DISSOLVE);
        db.execute("ALTER TABLE account_household_receipt ADD CONSTRAINT test_confirm_failure CHECK (FALSE)");
        try {
            json(confirm(preview,true),alex.session(),503,DISSOLVE);
        } finally {
            db.execute("ALTER TABLE account_household_receipt DROP CONSTRAINT test_confirm_failure");
        }
        assertEquals(2,db.queryForObject("SELECT count(*) FROM private_list_item WHERE household_id=?",Integer.class,household));
        json(use(PREVIEW,link),bea.session(),200,PREVIEW);
        json(confirm(preview,true),alex.session(),204,DISSOLVE);
        json(confirm(preview,true),alex.session(),204,DISSOLVE);
        json(use(PREVIEW,link),bea.session(),410,PREVIEW);
        json(get(HOME),alex.session(),204,HOME);
        json(get(HOME),lisa.session(),204,HOME);
        assertEquals(0,db.queryForObject("SELECT count(*) FROM household_common_item WHERE household_id=?",Integer.class,household));
        assertEquals(0,db.queryForObject("SELECT count(*) FROM shopping_trip_item WHERE trip_id=?",Integer.class,archive));
        assertEquals(0,db.queryForObject("SELECT count(*) FROM household_invitation WHERE household_id=?",Integer.class,household));
        assertEquals(1,db.queryForObject("SELECT count(*) FROM private_list_item WHERE id=? AND owner_id=? AND household_id IS NULL",
                Integer.class,alexItem,alex.id()));
        assertEquals(1,db.queryForObject("""
                SELECT count(*) FROM private_list_item WHERE id=? AND owner_id=? AND household_id IS NULL
                AND quantity=3 AND private_note='persönlich'
                """,Integer.class,lisaItem,lisa.id()));
        assertEquals(2,db.queryForObject("SELECT count(*) FROM private_list_item WHERE owner_id=?",Integer.class,lisa.id()));
        assertEquals("HOUSEHOLD_CLOSED",json(post(HOME).header("Idempotency-Key",createKey).content(founding),
                alex.session(),409,HOME).required("code").asString());
        found(alex,"Neuer Haushalt");
        json(confirm(preview,true),alex.session(),204,DISSOLVE);
        assertEquals("Neuer Haushalt",json(get(HOME),alex.session(),200,HOME).required("name").asString());
    }

    @Test void reservedAmountsBlockDissolutionAndTheDepartureOfTheShopperOrRecipient() throws Exception {
        Actor alex=account("Alex"), lisa=account("Lisa"), bea=account("Bea");
        UUID household=UUID.fromString(found(alex,"Zuhause"));
        String lisaMember=join(alex,lisa);
        String beaMember=join(alex,bea);
        UUID item=sharedItem(household,lisa,"Milch");
        trip(household,bea,item,true);
        JsonNode preview=json(get(DISSOLVE),alex.session(),200,DISSOLVE);
        assertEquals(1,preview.required("reservationCount").asInt());
        assertEquals("ACTIVE_PURCHASES",json(confirm(preview,true),alex.session(),409,DISSOLVE).required("code").asString());
        for (String id : List.of(lisaMember,beaMember)) {
            assertEquals("ACTIVE_PURCHASES",json(delete(HOME+"/members/"+id),alex.session(),409,HOME+"/members/{id}")
                    .required("code").asString());
        }
        json(delete(HOME+"/membership/"+beaMember),bea.session(),409,HOME+"/membership/{id}");
        assertEquals(1,db.queryForObject("SELECT count(*) FROM shopping_trip_item WHERE item_id=?",Integer.class,item));
        assertEquals(3,json(get(DISSOLVE),alex.session(),200,DISSOLVE).required("memberCount").asInt());
    }

    @Test void concurrentRenameAndDissolutionPreserveTheWinningAction() throws Exception {
        Actor alex=account("Alex");
        found(alex,"Zuhause");
        JsonNode preview=json(get(DISSOLVE),alex.session(),200,DISSOLVE);
        var responses=race(confirm(preview,true).header("Authorization",alex.session()),
                patch(HOME).header("Authorization",session(alex.email())).content("{\"name\":\"Anders\"}"));
        if (responses.getFirst().getStatus()==204) {
            assertEquals(403,responses.getLast().getStatus());
            json(get(HOME),alex.session(),204,HOME);
        } else {
            assertEquals(409,responses.getFirst().getStatus());
            assertEquals(200,responses.getLast().getStatus());
            assertEquals("Anders",json(get(HOME),alex.session(),200,HOME).required("name").asString());
        }
    }

    @Test void voluntaryDepartureNotifiesOnlyTheAdminOnceAndDissolutionRemovesTheTarget() throws Exception {
        String inbox = "/api/v1/me/notifications";
        Actor admin = account("Alex"), member = account("Lisa"), other = account("Bea");
        String household = found(admin, "Zuhause");
        String membership = join(admin, member);
        assertTrue(json(get(inbox), admin.session(), 200, inbox).isEmpty());
        var departure = HOME + "/membership/" + membership;
        json(delete(departure), member.session(), 204, HOME + "/membership/{id}");
        json(delete(departure), member.session(), 204, HOME + "/membership/{id}");
        var notices = json(get(inbox), admin.session(), 200, inbox);
        assertEquals(1, notices.size());
        var first = notices.get(0);
        assertEquals("REVIEW_OPEN_QUANTITIES", first.required("kind").asString());
        assertEquals(household, first.required("householdId").asString());
        assertTrue(json(get(inbox), member.session(), 200, inbox).isEmpty());
        assertTrue(json(get(inbox), other.session(), 200, inbox).isEmpty());

        JsonNode preview = json(get(DISSOLVE), admin.session(), 200, DISSOLVE);
        json(confirm(preview,true), admin.session(), 204, DISSOLVE);
        var stale = json(get(inbox), admin.session(), 200, inbox).get(0);
        assertEquals(first.required("id"), stale.required("id"));
        assertTrue(stale.required("householdId").isNull());
    }
}
