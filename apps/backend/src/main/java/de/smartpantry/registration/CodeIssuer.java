package de.smartpantry.registration;

import java.util.UUID;

/** Aufruf in derselben Transaktion wie Anlage oder Ersatz. */
public interface CodeIssuer {
    void issue(UUID user);
}
