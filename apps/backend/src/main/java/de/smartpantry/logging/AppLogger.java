package de.smartpantry.logging;

import java.util.UUID;

/** Technische Fehler ohne Rohdaten oder Freitext. */
public interface AppLogger {
    enum Failure { REQUEST_FAILED, OPERATION_FAILED }

    void error(Failure failure, UUID correlationId);
}
