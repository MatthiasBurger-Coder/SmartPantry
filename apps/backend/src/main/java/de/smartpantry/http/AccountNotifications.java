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
    record Notice(UUID id, String kind, Instant createdAt, UUID householdId,
            @com.fasterxml.jackson.annotation.JsonInclude(com.fasterxml.jackson.annotation.JsonInclude.Include.NON_NULL)
            String discardedValue) {}
    private final Sessions sessions;
    private final JdbcTemplate db;

    AccountNotifications(Sessions sessions, JdbcTemplate db) {
        this.sessions = sessions;
        this.db = db;
    }

    @GetMapping("/api/v1/me/notifications")
    ResponseEntity<?> list(HttpServletRequest request, HttpServletResponse response) {
        return sessions.authenticated(request, response, (owner, now) -> ResponseEntity.ok(db.query("""
                SELECT n.id, n.kind, n.created_at, m.household_id, CASE WHEN active.user_id IS NOT NULL THEN e.proposed END AS discarded_value
                FROM account_notification n LEFT JOIN household_member m
                  ON n.kind = 'REVIEW_OPEN_QUANTITIES' AND m.household_id = n.household_id
                  AND m.user_id = n.recipient_id AND m.role = 'ADMIN'
                LEFT JOIN shopping_field_event e ON e.notice_id=n.id
                LEFT JOIN household_member active ON active.household_id=e.household_id AND active.user_id=n.recipient_id
                  AND COALESCE(active.membership_id,active.user_id)=e.membership_id
                WHERE n.recipient_id=? ORDER BY n.created_at DESC, n.id
                """, (row, index) -> new Notice(row.getObject("id", UUID.class), row.getString("kind"),
                    row.getTimestamp("created_at").toInstant(), row.getObject("household_id", UUID.class),
                    row.getString("discarded_value")), owner)));
    }
}
