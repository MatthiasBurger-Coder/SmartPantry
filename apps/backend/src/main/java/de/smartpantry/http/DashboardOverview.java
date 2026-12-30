package de.smartpantry.http;

import jakarta.servlet.http.HttpServletRequest;
import jakarta.servlet.http.HttpServletResponse;
import java.math.BigDecimal;
import java.sql.Timestamp;
import java.time.Instant;
import java.time.ZoneId;
import java.util.ArrayList;
import java.util.List;
import java.util.UUID;
import org.springframework.http.ResponseEntity;
import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.web.bind.annotation.GetMapping;
import org.springframework.web.bind.annotation.RestController;

@RestController
final class DashboardOverview {
    static final String PATH = "/api/v1/me/overview";
    record Article(UUID id, String name, BigDecimal quantity, String unit, boolean shared) {}
    record Shopping(int total, int today, int shared, List<Article> preview) {}
    record Home(String name, String role, int members) {}
    record Summary(Shopping shopping, Home household, int notifications) {}

    private final Sessions sessions;
    private final JdbcTemplate db;

    DashboardOverview(Sessions sessions, JdbcTemplate db) {
        this.sessions = sessions;
        this.db = db;
    }

    @GetMapping(PATH)
    ResponseEntity<?> overview(HttpServletRequest request, HttpServletResponse response) {
        return sessions.authenticated(request, response, (owner, now) -> {
            var homes = db.query("""
                    SELECT COALESCE(m.personal_name,h.name) AS name,m.role,
                           (SELECT COUNT(*) FROM household_member WHERE household_id=h.id) AS members
                    FROM household_member m JOIN household h ON h.id=m.household_id WHERE m.user_id=?
                    """, (row,index) -> new Home(row.getString("name"),row.getString("role"),row.getInt("members")),owner);
            int notifications = db.queryForObject("SELECT COUNT(*) FROM account_notification WHERE recipient_id=?",
                    Integer.class,owner);
            return ResponseEntity.ok(new Summary(shopping(owner,now),homes.isEmpty() ? null : homes.getFirst(),notifications));
        });
    }

    private Shopping shopping(UUID owner, Instant now) {
        var zone = ZoneId.of("Europe/Berlin");
        var midnight = now.atZone(zone).toLocalDate().atStartOfDay(zone).toInstant();
        // Gleiche Sichtbarkeit und Reihenfolge wie in der persönlichen Liste. Keine privaten Notizen laden.
        return db.query("""
                SELECT p.id,p.name,p.quantity,p.unit,p.household_id IS NOT NULL AS shared,COUNT(*) OVER() AS total,
                       COUNT(p.household_id) OVER() AS shared_count,
                       SUM(CASE WHEN p.created_at>=? THEN 1 ELSE 0 END) OVER() AS today_count
                FROM private_list_item p
                LEFT JOIN household_member m ON m.user_id=p.owner_id AND m.household_id=p.household_id
                WHERE p.owner_id=? AND (p.household_id IS NULL OR m.user_id IS NOT NULL)
                ORDER BY p.created_at,p.id LIMIT 4
                """, rows -> {
            var preview = new ArrayList<Article>();
            if (!rows.next()) return new Shopping(0,0,0,preview);
            var result = new Shopping(rows.getInt("total"),rows.getInt("today_count"),rows.getInt("shared_count"),preview);
            do {
                preview.add(new Article(rows.getObject("id",UUID.class),rows.getString("name"),
                        rows.getBigDecimal("quantity"),rows.getString("unit"),rows.getBoolean("shared")));
            } while (rows.next());
            return result;
        },Timestamp.from(midnight),owner);
    }
}
