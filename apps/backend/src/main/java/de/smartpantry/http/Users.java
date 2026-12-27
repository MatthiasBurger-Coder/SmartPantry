package de.smartpantry.http;

import de.smartpantry.registration.Registration;
import de.smartpantry.replay.Idempotency;
import jakarta.servlet.http.HttpServletRequest;
import java.util.Collections;
import java.util.Map;
import java.util.UUID;
import org.springframework.http.ResponseEntity;
import org.springframework.web.bind.annotation.PostMapping;
import org.springframework.web.bind.annotation.RestController;
import tools.jackson.core.JacksonException;
import tools.jackson.databind.JsonNode;

@RestController
public class Users {
    private final Registration registration;
    private final ReplayStore replay;

    public Users(Registration registration, ReplayStore replay) {
        this.registration = registration;
        this.replay = replay;
    }

    @PostMapping("/api/v1/users")
    public ResponseEntity<?> create(HttpServletRequest request) {
        var keys = Collections.list(request.getHeaders("Idempotency-Key"));
        if (keys.size() != 1 || !keys.getFirst().matches("(?i)[a-f0-9]{8}-[a-f0-9]{4}-4[a-f0-9]{3}-[89ab][a-f0-9]{3}-[a-f0-9]{12}"))
            return JsonInput.error(400);
        try {
            var body = JsonInput.read(request);
            UUID id = replay.execute("POST/v1/users/anonymous", UUID.fromString(keys.getFirst()), body,
                    () -> registration.register(parse(body)));
            return ResponseEntity.status(201).body(Map.of("id", id));
        } catch (JsonInput.Invalid e) { return JsonInput.error(e.status); }
        catch (Registration.InvalidInput | JacksonException e) { return JsonInput.error(400); }
        catch (Idempotency.Changed e) { return ResponseEntity.unprocessableContent().body(Map.of("code","KEY_REUSED")); }
        catch (Idempotency.Busy e) { return ResponseEntity.status(409).body(Map.of("code","IDEMPOTENCY_IN_PROGRESS")); }
        catch (Registration.EmailConflict e) { return ResponseEntity.status(409).body(Map.of("code","EMAIL_CONFLICT")); }
        catch (RuntimeException e) { return JsonInput.error(503); }
    }

    private Registration.Request parse(JsonNode body) {
        for (String name : body.propertyNames()) {
            var field = body.get(name);
            if (field.isNull()) continue;
            if (name.equals("address")) {
                if (!field.isObject()) throw new Registration.InvalidInput();
                for (var part : field) if (!part.isNull() && !part.isString()) throw new Registration.InvalidInput();
            } else if (name.equals("termsAccepted") ? !field.isBoolean() : !field.isString())
                throw new Registration.InvalidInput();
        }
        return JsonInput.JSON.treeToValue(body, Registration.Request.class);
    }
}
