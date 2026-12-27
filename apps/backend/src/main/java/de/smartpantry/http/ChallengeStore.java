package de.smartpantry.http;

import de.smartpantry.registration.AccountPolicy;

import de.smartpantry.registration.CodeIssuer;
import java.security.*;
import java.sql.Timestamp;
import java.time.Clock;
import java.util.*;
import javax.crypto.*;
import javax.crypto.spec.*;
import org.springframework.beans.factory.ObjectProvider;
import org.springframework.beans.factory.annotation.Value;
import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.mail.SimpleMailMessage;
import org.springframework.mail.javamail.JavaMailSender;
import org.springframework.scheduling.annotation.Scheduled;
import org.springframework.stereotype.Component;
import org.springframework.transaction.support.TransactionTemplate;

import static java.nio.charset.StandardCharsets.UTF_8;

@Component
class ChallengeStore implements CodeIssuer {
    private final SecureRandom random = new SecureRandom();
    private final JdbcTemplate db;
    private final TransactionTemplate tx;
    private final Clock clock;
    private final AccountPolicy policy;
    private final String secret;
    private final ObjectProvider<JavaMailSender> sender;

    ChallengeStore(JdbcTemplate db, TransactionTemplate tx, Clock clock, AccountPolicy policy,
                   @Value("${smartpantry.code-secret:}") String secret, ObjectProvider<JavaMailSender> sender) {
        this.db = db;
        this.tx = tx;
        this.clock = clock;
        this.policy = policy;
        this.secret = secret;
        this.sender = sender;
    }

    private byte[] mac(String value) {
        if (secret.strip().length() < 32) throw new IllegalStateException();
        try {
            Mac mac = Mac.getInstance("HmacSHA256");
            mac.init(new SecretKeySpec(secret.getBytes(UTF_8), "HmacSHA256"));
            return mac.doFinal(value.getBytes(UTF_8));
        } catch (GeneralSecurityException e) { throw new IllegalStateException(); }
    }

    byte[] digest(UUID user, UUID version, String code) {
        return mac("verify-email/" + user + "/" + version + "/" + code);
    }

    private byte[] crypt(int mode, UUID user, UUID version, byte[] input) {
        try {
            Cipher cipher = Cipher.getInstance("AES/GCM/NoPadding");
            byte[] nonce = Arrays.copyOf(mac("nonce/" + version), 12);
            cipher.init(mode, new SecretKeySpec(mac("delivery/" + version), "AES"), new GCMParameterSpec(128, nonce));
            cipher.updateAAD(user.toString().getBytes(UTF_8));
            return cipher.doFinal(input);
        } catch (GeneralSecurityException e) { throw new IllegalStateException(); }
    }

    @Override public void issue(UUID user) {
        UUID version = UUID.randomUUID();
        String code = String.format(Locale.ROOT, "%08d", random.nextInt(100_000_000));
        Timestamp now = Timestamp.from(clock.instant());
        db.update("""
                INSERT INTO email_challenge(user_id,version,issued,digest,material,due)
                VALUES (?,?,?,?,?,?) ON CONFLICT(user_id) DO UPDATE SET
                version=excluded.version,issued=excluded.issued,digest=excluded.digest,
                material=excluded.material,due=excluded.due,failures=0,attempts=0,delivery='PENDING'
                """, user, version, now, digest(user, version, code),
                crypt(Cipher.ENCRYPT_MODE, user, version, code.getBytes(UTF_8)), now);
    }

    @Scheduled(fixedDelay = 30000, initialDelay = 30000)
    void expire() {
        db.update("""
                UPDATE email_challenge SET material=NULL,delivery='EXPIRED'
                WHERE delivery='PENDING' AND issued<=?
                """, Timestamp.from(clock.instant().minusSeconds(policy.lifetime())));
    }

    @Scheduled(fixedDelay = 1000)
    void dispatch() {
        var mail = sender.getIfAvailable();
        if (mail == null) return;
        tx.executeWithoutResult(status -> deliver(mail));
    }

    // Sperre bis zur SMTP-Antwort. Andere Worker überspringen diese Zeile.
    void deliver(JavaMailSender mail) {
        var rows = db.queryForList("""
                SELECT c.*, a.email, u.status FROM email_challenge c
                JOIN user_account a ON a.id=c.user_id JOIN user_credentials u ON u.user_id=c.user_id
                WHERE c.delivery='PENDING' AND c.due<=? ORDER BY due LIMIT 1 FOR UPDATE OF c SKIP LOCKED
                """, Timestamp.from(clock.instant()));
        if (rows.isEmpty()) return;
        var row = rows.getFirst();
        var user = (UUID) row.get("user_id");
        var version = (UUID) row.get("version");
        var issued = ((Timestamp) row.get("issued")).toInstant();
        int attempts = (int) row.get("attempts");
        String state = "EXPIRED";
        if (policy.usable(issued, (int) row.get("failures"), clock.instant())
                && "PENDING_VERIFICATION".equals(row.get("status"))) {
            attempts++;
            try {
                byte[] plain = crypt(Cipher.DECRYPT_MODE, user, version, (byte[]) row.get("material"));
                var message = new SimpleMailMessage();
                message.setFrom("SmartPantry <noreply@smartpantry.invalid>");
                message.setTo((String) row.get("email"));
                message.setSubject("SmartPantry · E-Mail bestätigen");
                message.setText("Dein Bestätigungscode ist " + new String(plain, UTF_8) + ". Er gilt " + policy.lifetime() + " Sekunden ab Anforderung.");
                Arrays.fill(plain, (byte) 0);
                mail.send(message);
                state = "SENT";
            } catch (RuntimeException failure) {
                state = attempts == 3 ? "FAILED" : "PENDING";
            }
        }
        db.update("""
                UPDATE email_challenge SET attempts=?,delivery=?,due=?,
                material=CASE WHEN ?='PENDING' THEN material ELSE NULL END WHERE user_id=? AND version=?
                """, attempts, state, Timestamp.from(issued.plusSeconds(attempts == 1 ? 30 : 120)), state, user, version);
    }
}
