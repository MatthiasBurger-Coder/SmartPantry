package de.smartpantry.http;

import jakarta.servlet.http.HttpServletRequest;
import jakarta.servlet.http.HttpServletResponse;
import java.time.Instant;
import java.util.UUID;
import org.springframework.http.ResponseEntity;
import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.web.bind.annotation.GetMapping;
import org.springframework.web.bind.annotation.RestController;

@RestController
final class AccountNotifications {
    record Notice(UUID id, String kind, Instant createdAt, UUID householdId) {}
    private final Sessions sessions;
    private final JdbcTemplate db;

    AccountNotifications(Sessions sessions, JdbcTemplate db) {
        this.sessions = sessions;
        this.db = db;
    }

    @GetMapping("/api/v1/me/notifications")
    ResponseEntity<?> list(HttpServletRequest request, HttpServletResponse response) {
        return sessions.authenticated(request, response, (owner, now) -> ResponseEntity.ok(db.query("""
                SELECT n.id, n.kind, n.created_at, m.household_id
                FROM account_notification n LEFT JOIN household_member m
                  ON m.household_id = n.household_id AND m.user_id = n.recipient_id AND m.role = 'ADMIN'
                WHERE n.recipient_id=? ORDER BY n.created_at DESC, n.id
                """, (row, index) -> new Notice(row.getObject("id", UUID.class), row.getString("kind"),
                    row.getTimestamp("created_at").toInstant(), row.getObject("household_id", UUID.class)), owner)));
    }
}
