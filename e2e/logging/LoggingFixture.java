package de.smartpantry;

import java.util.List;
import java.util.concurrent.CopyOnWriteArrayList;
import org.springframework.web.bind.annotation.GetMapping;
import org.springframework.web.bind.annotation.PostMapping;
import org.springframework.web.bind.annotation.RequestBody;
import org.springframework.web.bind.annotation.RequestHeader;
import org.springframework.web.bind.annotation.RestController;

@RestController
class LoggingFixture {
    private final List<String> exports = new CopyOnWriteArrayList<>();

    @GetMapping("/fixture/failure")
    void fail(@RequestHeader("X-Synthetic-Markers") String markers) {
        throw new IllegalStateException(markers);
    }

    @PostMapping("/fixture/export")
    void receive(@RequestBody String payload) {
        exports.add(payload);
    }

    @GetMapping("/fixture/export")
    List<String> exported() {
        return List.copyOf(exports);
    }
}
