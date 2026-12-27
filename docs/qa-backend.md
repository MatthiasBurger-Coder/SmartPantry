# Sprint 2 – Fehlerausgabe und Registrierung

Lokaler Arbeitsstand auf Basis von `3d6ae24`, 27.12.2026. Linux unter WSL2,
Docker, Temurin 25.0.5.1, Gradle 9.9.4, Spring Boot 4.2.1, JUnit 6.1.3.
Alle Beispiele sind synthetisch. Der Ausgangsstand enthielt den
Korrelationsfilter und den Registrierungstest. Der gemeinsame Lauf mit dem
neuen Logging und dem PIT-Piloten bestand mit 73 JUnit-Fällen in 30 Sekunden.

```bash
docker compose run --rm --no-deps backend-test ./gradlew --no-daemon checkPush pitRegistration
```

Der lokale Bericht steht unter `apps/backend/build/verification`. Die Tests
verwenden H2, MockMvc und einen lokalen HTTP-Server. Der Lauf umfasst weder
PostgreSQL noch den späteren Telemetrieeingang aus #9.

## #8 – Fehler ohne Nutzdaten

[RequestLoggingTest](../apps/backend/src/test/java/de/smartpantry/RequestLoggingTest.java)
prüft Spring MVC mit dem echten Filter und dem Aspekt.
[OutputTest](../apps/backend/src/test/java/de/smartpantry/logging/OutputTest.java)
prüft Ausgabe, Aufbewahrung und Export.

| Kriterium und Risiko | Fall und erwartetes Verhalten | Ergebnis |
| --- | --- | --- |
| LOG-8-1/5 · vermischte Anfragen | Zwei parallele Aufrufe mit unterschiedlichen IDs. Erst scheitert die Administration, im zweiten Lauf der mobile Client. Nur die jeweilige Fehler-ID darf erscheinen. | Bestanden. Pro Lauf genau eine Meldung. Folgeaufruf mit frischer ID. Kontext nach Erfolg, Fehler und asynchronem Fehler entfernt. |
| LOG-8-2 · Doppelmeldung oder Datenabfluss | Eine mit `@Scheduled` markierte Methode wirft eine Ausnahme mit Testmarker und Zeilenumbruch. Den Aufruf über HTTP und außerhalb von HTTP prüfen. | Bestanden. Genau eine JSON-Zeile auf stdout mit BACKEND und ERROR. Über HTTP REQUEST_FAILED und leere Antwort mit 500, sonst OPERATION_FAILED. Kein Testmarker. |
| LOG-8-3 · abgelaufene Kopien | Reale Tagesdateien unter kontrollierter Uhr. Der Bereinigungslauf muss auch ohne neue Ereignisse und beim Neustart abgelaufene Dateien löschen. | Bestanden. Eine zukünftige Zeit im Inhalt verschob die Löschung nicht. Das Testverfahren ruft die stündliche Bereinigung direkt auf. |
| LOG-8-4 · Ausfall des Exportziels | Identischer MockMvc-Aufruf bei abgeschaltetem Export, blockierendem Empfänger, voller Warteschlange und HTTP 503. | Bestanden. Ohne Ziel kein Empfang. 50 weitere Aufrufe innerhalb von zwei Sekunden mit unverändertem HTTP 200 und Antworttext. Insgesamt 52 lokale Einträge. Nach Timeout und 503 folgten weitere Sendeversuche für nachfolgende Ereignisse. |

### Betrieb

Der [Adapter](../apps/backend/src/main/java/de/smartpantry/logging/Slf4jAppLoggerAdapter.java)
schreibt über einen eigenen Logback-Logger auf stdout. Die normale
Spring-Startausgabe bleibt separat formatiert. [Compose](../compose.yaml)
schaltet die Kopie des Docker-Treibers für den Dienst `backend` ab.
Ein isolierter Aufruf mit `docker compose run --rm --no-deps -d backend sh -c 'echo synthetic-probe; sleep 6'`
ergab bei `docker inspect` den Treiber `none`. Ein Lesen über `docker logs`
war ausgeschlossen. Der zum Prüfzeitpunkt schon laufende Entwicklungscontainer
verwendete noch `json-file`. Er wurde nicht neu erstellt. Die Änderung greift
erst bei Neuerstellung. Bestehende Kopien sowie externe Weiterleitungen muss
der Betrieb gesondert prüfen und fristgerecht löschen.

Beide Optionen sind standardmäßig aus. Sie lassen sich über Spring-Eigenschaften setzen.

- `smartpantry.logging.directory` aktiviert ein privates Verzeichnis pro Instanz
  außerhalb des Repositorys. Der Adapter schreibt höchstens 1 MiB pro UTC-Tag
  und verwirft weitere Archivkopien dieses Tages. Maßgeblich ist der Eingang.
  Ab sechs Kalendertagen löscht er beim Start und stündlich, mit Reserve für
  die Sieben-Tage-Frist. Verzeichnis und Uhr müssen verfügbar sein. Während
  längerer Stillstände oder bei Dateisystemfehlern muss der Betrieb die
  Löschung sicherstellen. Keine Kopien in Backups aufnehmen.
- `smartpantry.logging.otlp-url` setzt den vollständigen OTLP/HTTP-Endpunkt
  einschließlich `/v1/logs`. Ein Worker sendet nur bereinigte JSON-Ereignisse,
  maximal 32 weitere warten im Speicher. Bei Überlast gehen neue Exporte
  verloren. Der Timeout beträgt zwei Sekunden. Es gibt keine Wiederholung
  für fehlgeschlagene Ereignisse. Ein externer Collector wurde nicht genutzt.

## #19 – Mutation der Zustimmung

**QA-19-1/2 bestanden.** Die Gradle-Aufgabe `pitRegistration` verwendet
PIT 1.31.1 und das JUnit-Plugin 1.2.3. Das Profil beschränkt sich auf
`NEGATE_CONDITIONALS` in `RegistrationValidation.validate`. PIT meldete
in drei Sekunden 18 erzeugte und 18 getötete Mutanten, 0 überlebende und
0 ungedeckte, entsprechend 100 % für diesen Ausschnitt. Die umgekehrte
Zustimmungsprüfung in Zeile 28, Index 13, scheiterte an
`requiresDisplayNamePasswordAndExplicitConsent`. Nachweis in
`pit-registration/mutations.xml`. Keine Ausnahme erforderlich. Dieser Wert
ist keine allgemeine Mutationsabdeckung und keine Merge-Sperre für #42.

## #35 – Vergleich am Registrierungsport

**QA-35-1 bestanden.** In einer isolierten Kopie wurde ein deutschsprachiges
Cucumber-Szenario mit Cucumber Java und JUnit Platform Engine 8.1.0 sowie
JUnit Platform Suite gegen denselben Port ausgeführt. Beide Tests verwenden
den Namen A, dieselbe synthetische E-Mail und dasselbe Testpasswort,
Bedingungsversion 1.2 und fehlende Zustimmung. Erwartet wurden
`InvalidInput` und kein Schreiben. Der JUnit-Test untersagt zusätzlich
das Hashen und prüft auch die ausdrückliche Ablehnung.

```bash
./gradlew --no-daemon test --tests '*ConsentTest' --tests '*RegistrationServiceTest.requiresDisplayNamePasswordAndExplicitConsent' --rerun-tasks
```

| Zustand im temporären Piloten | JUnit | Cucumber |
| --- | --- | --- |
| Original | bestanden, 40 ms | bestanden, 128 ms |
| Prüfung von termsAccepted entfernt | fehlgeschlagen, 50 ms | fehlgeschlagen, 145 ms |
| Original wiederhergestellt | bestanden, 53 ms | bestanden, 174 ms |

Die Zeiten stammen aus den Testsuite-XML-Dateien dreier Läufe und dienen
der Orientierung. Die manuelle Gegenprobe zählt nicht zum PIT-Ergebnis.

**QA-35-2** – Für #39 und #40 bleibt der
[JUnit-Test](../apps/backend/src/test/java/de/smartpantry/registration/RegistrationServiceTest.java)
allein bestehen. Der deutsche Szenariotext macht die Erwartung gut lesbar.
Für diese einzelne Regel brauchte er zusätzliche Schritte, eine eigene
Suite und weitere Abhängigkeiten, ohne einen zusätzlichen Fehler zu erkennen.
Der Vergleichsaufruf ist daher ausschließlich für die temporäre Kopie dokumentiert.
