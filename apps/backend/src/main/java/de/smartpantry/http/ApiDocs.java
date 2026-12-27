package de.smartpantry.http;

import org.springframework.boot.autoconfigure.condition.ConditionalOnProperty;
import org.springframework.core.io.ClassPathResource;
import org.springframework.http.ResponseEntity;
import org.springframework.web.bind.annotation.GetMapping;
import org.springframework.web.bind.annotation.PathVariable;
import org.springframework.web.bind.annotation.RestController;

@RestController
@ConditionalOnProperty(name = "smartpantry.docs", havingValue = "true")
class ApiDocs {
    @GetMapping(value = "/openapi.json", produces = "application/json")
    ClassPathResource contract() {
        return new ClassPathResource("openapi.json");
    }

    @GetMapping("/swagger-ui/{name}")
    ResponseEntity<ClassPathResource> asset(@PathVariable String name) {
        String type = switch (name) {
            case "index.html" -> "text/html;charset=UTF-8";
            case "swagger-ui.css" -> "text/css";
            case "init.js", "swagger-ui-bundle.js" -> "text/javascript";
            default -> null;
        };
        if (type == null) return ResponseEntity.notFound().build();
        return ResponseEntity.ok().header("Content-Type", type)
                .header("Content-Security-Policy", "default-src 'none'; script-src 'self'; style-src 'self' 'unsafe-inline'; img-src 'self' data:; connect-src 'self'; frame-ancestors 'none'")
                .body(new ClassPathResource("api-docs/" + name));
    }
}
