package de.smartpantry.http;

import com.networknt.schema.SchemaRegistry;
import com.networknt.schema.SpecificationVersion;
import org.springframework.mock.web.MockHttpServletResponse;

import static org.junit.jupiter.api.Assertions.*;

final class OpenApiResponse {
    private static final tools.jackson.databind.JsonNode API =
            JsonInput.JSON.readTree(OpenApiResponse.class.getResourceAsStream("/openapi.json"));

    static void assertMatches(String path, String method, MockHttpServletResponse result) {
        var response = API.required("paths").required(path).required(method)
                .required("responses").required(String.valueOf(result.getStatus()));
        if (response.has("$ref")) response = API.requiredAt(response.required("$ref").asString().substring(1));
        if (response.has("headers")) {
            for (String header : response.required("headers").propertyNames()) assertNotNull(result.getHeader(header), header);
        }
        if (!response.has("content")) {
            assertEquals(0, result.getContentAsByteArray().length);
            return;
        }
        var definition = response.requiredAt("/content/application~1json/schema").asObject().deepCopy();
        definition.set("components", API.required("components"));
        var schema = SchemaRegistry.withDefaultDialect(SpecificationVersion.DRAFT_2020_12).getSchema(definition);
        var errors = schema.validate(JsonInput.JSON.readTree(result.getContentAsByteArray()));
        assertTrue(errors.isEmpty(), errors::toString);
    }
}
