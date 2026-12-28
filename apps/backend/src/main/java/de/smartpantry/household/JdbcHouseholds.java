package de.smartpantry.household;

import java.util.Optional;
import java.util.UUID;
import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.stereotype.Repository;
import org.springframework.transaction.annotation.Transactional;

@Repository
public class JdbcHouseholds {
    public enum Outcome { CREATED, REPLAY, ALREADY_IN_HOUSEHOLD, KEY_REUSED, HOUSEHOLD_CLOSED }
    public record Creation(Outcome outcome, Optional<Household> household) {}

    private record Membership(Household household, UUID founder, UUID key, String originalName) {}

    private final JdbcTemplate db;

    public JdbcHouseholds(JdbcTemplate db) { this.db = db; }

    public Optional<Household> current(UUID owner) { return membership(owner).map(Membership::household); }

    private Optional<Membership> membership(UUID owner) {
        return db.query("""
                SELECT h.id,COALESCE(m.personal_name,h.name) AS name,m.role,h.created_by,h.creation_key,h.creation_name
                FROM household_member m JOIN household h ON h.id=m.household_id WHERE m.user_id=?
                """, (row, index) -> new Membership(new Household(row.getObject("id", UUID.class),
                row.getString("name"), Household.Role.valueOf(row.getString("role"))),
                row.getObject("created_by", UUID.class), row.getObject("creation_key", UUID.class),
                row.getString("creation_name")), owner).stream().findFirst();
    }

    @Transactional
    public Creation create(UUID owner, UUID key, String name) {
        // Auch zwei Sitzungen desselben Kontos können gleichzeitig gründen.
        db.queryForObject("SELECT id FROM user_account WHERE id=? FOR NO KEY UPDATE", UUID.class, owner);
        if (Boolean.TRUE.equals(db.queryForObject("""
                SELECT EXISTS(SELECT 1 FROM account_household_receipt WHERE owner_id=? AND creation_key=?)
                """, Boolean.class, owner, key))) return new Creation(Outcome.HOUSEHOLD_CLOSED, Optional.empty());
        var existing = membership(owner);
        if (existing.isPresent()) {
            var membership = existing.get();
            if (!owner.equals(membership.founder()) || !key.equals(membership.key()))
                return new Creation(Outcome.ALREADY_IN_HOUSEHOLD, Optional.empty());
            if (!name.equals(membership.originalName()))
                return new Creation(Outcome.KEY_REUSED, Optional.empty());
            return new Creation(Outcome.REPLAY, Optional.of(membership.household()));
        }
        var household = new Household(UUID.randomUUID(), name, Household.Role.ADMIN);
        db.update("INSERT INTO household(id,name,created_by,creation_key,creation_name) VALUES(?,?,?,?,?)",
                household.id(), name, owner, key, name);
        db.update("INSERT INTO household_member(user_id,household_id,role,membership_id) VALUES(?,?,?,?)",
                owner, household.id(), household.role().name(), UUID.randomUUID());
        return new Creation(Outcome.CREATED, Optional.of(household));
    }
}
