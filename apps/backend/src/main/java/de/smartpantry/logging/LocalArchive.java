package de.smartpantry.logging;

import java.io.IOException;
import java.nio.file.*;
import java.time.Clock;
import java.time.LocalDate;
import java.time.ZoneOffset;
import java.util.concurrent.*;

/** Optionales privates Verzeichnis. Ein UTC-Tag pro Datei, höchstens 1 MiB pro Tag. */
final class LocalArchive implements AutoCloseable {
    private final Path directory;
    private final Clock clock;
    private final ScheduledExecutorService timer = Executors.newSingleThreadScheduledExecutor(
            Thread.ofPlatform().daemon().factory());

    LocalArchive(Path directory, Clock clock) throws IOException {
        this.directory = Files.createDirectories(directory);
        this.clock = clock;
        purge();
        timer.scheduleAtFixedRate(() -> {
            try { purge(); }
            catch (IOException ignored) { /* Beim nächsten Intervall erneut versuchen. */ }
        }, 1, 1, TimeUnit.HOURS);
    }

    private LocalDate today() { return LocalDate.ofInstant(clock.instant(), ZoneOffset.UTC); }

    synchronized void purge() throws IOException {
        // Ein Tag Reserve für die stündliche Bereinigung bei ruhendem Betrieb.
        var cutoff = today().minusDays(6);
        try (var files = Files.newDirectoryStream(directory, "events-????-??-??.jsonl")) {
            for (var file : files) {
                var name = file.getFileName().toString();
                if (name.matches("events-[0-9]{4}-[0-9]{2}-[0-9]{2}\\.jsonl")
                        && name.compareTo("events-" + cutoff + ".jsonl") <= 0) {
                    Files.deleteIfExists(file);
                }
            }
        }
    }

    synchronized void append(String line) {
        try {
            var path = directory.resolve("events-" + today() + ".jsonl");
            var bytes = (line + "\n").getBytes(java.nio.charset.StandardCharsets.UTF_8);
            if (!Files.exists(path) || Files.size(path) + bytes.length <= 1_048_576) {
                Files.write(path, bytes, StandardOpenOption.CREATE, StandardOpenOption.APPEND,
                        LinkOption.NOFOLLOW_LINKS);
            }
        } catch (IOException ignored) {
            // Der Bericht auf stdout bleibt bei einem vollen Datenträger erhalten.
        }
    }

    @Override public void close() { timer.shutdownNow(); }
}
