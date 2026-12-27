# Registrierung mit zwei PostgreSQL-Umgebungen

[VAL-06 aus #4](https://github.com/MatthiasBurger-Coder/SmartPantry/issues/4)
verlangt eine Prüfung des realen PostgreSQL-Katalogs. Für den Vergleich aus
[#27](https://github.com/MatthiasBurger-Coder/SmartPantry/issues/27) führen
beide Umgebungen dieselben [JUnit-Fälle](../apps/backend/src/test/java/de/smartpantry/registration/RegistrationPostgresCases.java)
über den Anwendungsport aus. Seit Sprint 5 laufen zusätzlich die gleichen
[Kontotests](../apps/backend/src/test/java/de/smartpantry/http/AccountPostgresCases.java)
mit MockMvc und PostgreSQL in beiden Umgebungen.

## Start

Im Projektstamm mit einem lokalen Linux-Docker-Daemon ausführen.

```bash
npm run test:registration
npm run test:testcontainers
```

Der erste Lauf verwendet den bisherigen [Compose-Datenbankdienst](../compose.registration.yaml).
Beim zweiten Lauf startet [Compose](../compose.testcontainers.yaml) nur den
JDK-25-Prozess. Der Runner nutzt das Hostnetz und erhält Zugriff auf den lokalen
Docker-Socket. Diesen Befehl nur für vertrauenswürdigen Code verwenden.
Alternativ mit lokalem JDK 25 im Ordner `apps/backend` direkt
`./gradlew --no-daemon testcontainersTest` starten. Ein CI-Runner benötigt
dafür ebenfalls Docker und Zugriff auf die Images für PostgreSQL und Testcontainers.

Die [gemeinsame Konfiguration](../apps/backend/src/test/java/de/smartpantry/PostgresFixture.java)
startet über die JUnit-Erweiterung pro Testklasse eine PostgreSQL-18-Instanz mit zufälligem
Passwort, eigenem Testbenutzer, temporärem Speicher und zufälligem Port auf
Loopback. Die Verbindungsdaten setzt Spring für diesen Testkontext dynamisch.
Vor jedem Zurücksetzen prüfen die Tests Datenbanknamen und Hauptversion.
Die JUnit-Erweiterung beendet die Instanz nach der Klasse auch bei Fehlern.
Fehlt Docker, muss der Testlauf fehlschlagen. Ein H2-Ersatz würde die Aussagen
über die Transaktion und den Katalog ungültig machen.

## Prüffälle

| Kriterium | Risiko und erwartetes Ergebnis |
| --- | --- |
| QA-27-1 | Die Testdatenbank darf keine Entwicklungsdaten verwenden. Nach Abschluss liefert `docker ps -aq --filter label=de.smartpantry.test=registration` bei einem isolierten Lauf keine ID. |
| QA-27-2 | Zwei gleichzeitige Anfragen für unterschiedlich geschriebene Adressen ergeben einen Erfolg und einen Konflikt. Es bleibt genau ein vollständiges Konto. |
| QA-27-3 | Eine zusätzliche Eindeutigkeitsregel auf dem Status erzwingt einen Fehler beim Schreiben der Zugangsdaten. Nur das zuvor angelegte Konto bleibt erhalten. Der erwartete PostgreSQL-Fehler nennt `test_unique_status`. |
| VAL-06 | Der Tabellenkommentar dokumentiert alle sechs Sicherheitsfelder. Nur die Tabelle `user_credentials` enthält die Spalten. Der Startstatus ist `PENDING_VERIFICATION` und der Argon2id-Hash verifiziert das ursprüngliche Passwort. |

Für die npm-Aufrufe stehen die JUnit-Berichte unter
`apps/backend/build/registration/tests/postgresTest/index.html` und
`apps/backend/build/testcontainers/tests/testcontainersTest/index.html`.
Die jeweiligen JaCoCo-Berichte stehen daneben im Verzeichnis `jacoco`.
Der normale Gradle-Testlauf schließt beide Datenbank-Tags aus.

## Gegenproben für QA-27-1 und VAL-06

Die erste Gegenprobe startet nur den Java-Runner des bisherigen
Compose-Projekts. Er hat keinen Docker-Socket. Gradle muss mit einem Fehler
wegen der fehlenden Docker-Umgebung abbrechen.

```bash
docker compose -f compose.registration.yaml run --rm --no-deps registration \
  ./gradlew --no-daemon testcontainersTest
```

Die zweite Gegenprobe blendet eine Kopie des Schemas ohne Tabellenkommentar
nur für einen Lauf ein. Die Katalogprüfung muss scheitern und die
Testdatenbank danach entfernt sein. Anschließend beide vollständigen
Prüfungen mit dem unveränderten Schema wiederholen.

```bash
schema=$(mktemp)
sed '/^COMMENT ON TABLE/,$d' apps/backend/src/main/resources/schema.sql > "$schema"
docker compose -f compose.testcontainers.yaml run --rm \
  -v "$schema:/app/src/main/resources/schema.sql:ro" runner \
  ./gradlew --no-daemon testcontainersTest --tests '*documentsCredentialsOwnershipInPostgres'
docker ps -aq --filter label=de.smartpantry.test=registration
rm "$schema"
```

## Lokaler Nachweis

Der Commit, der diese Datei einführt, ist der Bezugspunkt
(`git log -1 --diff-filter=A --format=%H -- docs/testcontainers.md`).
Ausgangslage war die separate Compose-Suite. Unter Linux mit Docker Engine
29.10.2, Temurin 25, Gradle 9.9.4 und Testcontainers 2.0.5 liefen mit
synthetischen Daten beide Auswahlen mit je elf erfolgreichen Tests.
Konkurrenz, Rollback und VAL-06 ergaben in beiden Umgebungen dasselbe
Ergebnis. Die beiden Gegenproben lieferten jeweils Exitcode 1. Ohne Socket
meldete Testcontainers die fehlende Docker-Umgebung, ohne Kommentar meldete
`documentsCredentialsOwnershipInPostgres` den fehlenden Nachweis. Nach
der Gegenprobe blieb kein entsprechend markierter Datenbankcontainer übrig.
Der spätere [GitHub-Actions-Lauf](https://github.com/MatthiasBurger-Coder/SmartPantry/actions/runs/52033374521)
für `3d6ae24` bestätigte QA-27-1 bis QA-27-3. Das [Prüfskript](../scripts/check-postgres.sh)
setzt einen isolierten Docker-Host ohne weitere markierte Testinstanzen voraus.
Es prüft beide Fehlerursachen, die Bereinigung und die Anzahl ausgeführter
Fälle einschließlich Konkurrenz und Rollback. Die Compose-Suite bleibt erhalten.
