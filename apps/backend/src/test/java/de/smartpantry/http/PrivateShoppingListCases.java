package de.smartpantry.http;

import de.smartpantry.registration.Registration;
import java.util.UUID;
import org.junit.jupiter.api.Test;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.boot.test.context.SpringBootTest;
import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.test.web.servlet.MockMvc;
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
