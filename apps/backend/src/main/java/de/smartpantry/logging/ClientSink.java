package de.smartpantry.logging;

/** Nur vollständig validierte Clientereignisse, getrennt von internen Fehlern. */
public interface ClientSink {
    void accept(String validatedEvent);
}
