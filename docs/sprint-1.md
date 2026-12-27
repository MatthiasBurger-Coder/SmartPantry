# Sprint 1 – Grundlagen für Android und Registrierung

[Auswahl in #15](https://github.com/MatthiasBurger-Coder/SmartPantry/issues/15)
auf Basis von `4d93de8`. Der Ausgangsstand enthielt den mobilen Webclient
und einen HTTP-Test. Der lokale Registrierungsentwurf und die Mailpit-Anbindung
wurden übernommen. Das separate Experiment für browserbasiertes Logging bleibt
außerhalb des Sprintstands. Für Android gilt #43, für die Selbstregistrierung
gelten die Entscheidungen in #2 und #4.

## Nachweise zu #37

Die [Issue-Vorlage](../.github/ISSUE_TEMPLATE/nachweis.md) und die
[PR-Vorlage](../.github/pull_request_template.md) trennen Plattformen, Fälle und
Restrisiken. Der erste Prüfstand ist `badc305`. Für die Ergänzungen zu #4, #31
und #45 gilt der Nachtrag vom 27.12.2026 auf Basis von `36b913f`.
Seine SHA liefert `git log -1 --format=%H --grep="Sprint 1 abschließen"`. Alle folgenden Fälle verwenden synthetische Daten unter Linux mit
Node 24.19, npm 11 und den in der Lockdatei und im Gradle-Katalog festgelegten
Versionen. Für Java gilt Temurin 25 in Docker. Die Nachweise gelten ausschließlich
für diesen Kandidaten. Bei einem neuen Commit ohne Wiederholung bleibt ein
früheres PASS historisch.

**Gegenprobe QA-37-2/3** – Für eine Testrevision A seien Web PASS, native
Komponente FAIL, Installation MISSING, Geräteprüfung BLOCKED und echter
Transport DEFERRED (#46). Wird auf Revision B nur Web wiederholt, gilt dort
nur das neue Web-Ergebnis. Die fünf ursprünglichen Einträge bleiben unter A
erhalten. Auch ein grünes Metro-Bundle erfüllt den fehlenden Installationsbeleg
auf B nicht. Der Regressionstest für die zusätzlichen Health-Gruppen steht in
[HealthMvcTest](../apps/backend/src/test/java/de/smartpantry/HealthMvcTest.java).

## Registrierung

Die [Unit-Suite](../apps/backend/src/test/java/de/smartpantry/registration/RegistrationServiceTest.java)
läuft in `npm run verify`. Für die [Integration](../apps/backend/src/test/java/de/smartpantry/registration/RegistrationPostgresCases.java)
mit PostgreSQL 18 separat `npm run test:registration` starten. Einfügen mit
`ON CONFLICT (email)` begrenzt die Konfliktbehandlung auf die kanonische
Adresse. Andere Speicherfehler brechen die Transaktion ab.

| ID | Risiko und Testfall | Soll und beobachtetes Ergebnis |
|---|---|---|
| REG-01 | Integration, registersPendingAccountWithSeparateCredentials | PASS. Nur UUID, ein wartendes Konto, unverifizierte Merkmale, Serverzeit, kein Haushaltszugriff |
| REG-02 | Unit, requiresDisplayNamePasswordAndExplicitConsent und failsClosedWithoutTermsVersion | PASS. Ablehnung vor Hash und Schreibzugriff bei fehlenden Angaben, Zustimmung oder Version |
| REG-03 | Integration, duplicateLeavesOriginalUntouched und concurrentRequestsHaveOneWinner | PASS. Bei gleicher kanonischer Adresse genau ein vollständiger Datensatz |
| REG-04 | Integration, preservesProfilePhoneAndAddress und Unit, checksEveryAddressComponentAndCountry | PASS. Textwerte einschließlich 01067 bleiben erhalten, unvollständige Adresse scheitert |
| REG-05 | Integration, registersPendingAccountWithSeparateCredentials | PASS. Argon2id verifiziert das Original, getrennte Zugangsdaten, keine Geheimnisse in Ausgabe und Rückgabe |
| REG-06 | Integration, unrelatedUniqueViolationRollsBackEntireRegistration | PASS. Fremde Eindeutigkeitsverletzung führt zu StorageFailure und vollständigem Rollback |
| VAL-01 | Unit und Integration, rejectsInvalidPasswordBeforeHashing und roundTripsUnchanged | PASS. 14 und 257 Codepunkte sowie reiner Leerraum verworfen, 15 und 256 unverändert |
| VAL-02 | Unit und Integration, requiresBareAsciiMailbox und roundTripsUnchanged | PASS. ASCII-Grenzen, Punycode und unzulässige Formen unterschieden |
| VAL-03/04 | Unit und Integration, rejectsInvalidProfileBeforeHashing und roundTripsUnchanged | PASS. Optionales Telefonpaar und erlaubte Länge geprüft |
| VAL-05 | Dieselben Fälle mit Sprache und Zeitzone | PASS. Exakte Sprachliste, erweitertes en-US, UTC und Europe/Berlin ohne Vorgabewerte |
| VAL-06 | PostgreSQL, documentsCredentialsOwnershipInPostgres | PASS in Compose und mit [Testcontainers](testcontainers.md). Sechs Spalten nur bei UserCredentials samt Kommentar. Gegenprobe ohne Kommentar fehlgeschlagen |
| VAL-07 | Unit, reject mit fehlschlagenden Hasher- und Speicherattrappen | PASS. Jeder ungültige Fall scheitert vor beiden Aufrufen. HTTP-Wiederholung folgt in #5 |

## Anwendungen und Verträge

| ID | Ebene, Fall und Befehl | Soll und Befund |
|---|---|---|
| QA-16, QA-18, QA-26 | JUnit, ArchUnit, JaCoCo und MockMvc mit `npm run verify` | PASS. [Paketgrenzen, Abdeckung und HTTP-Gegenproben](backend.md) |
| QA-17-1–3 | `npm run test:architecture` mit [Regeln](../.dependency-cruiser.cjs) | PASS. Je ein zusätzlicher Import aus packages/api in jede App und zwischen den Apps in beiden Richtungen meldete Quelle und Ziel mit Exit 1. Ohne die vier Proben Exit 0 |
| QA-20-1–3 | Node, Vitest und Jest über `npm test` | PASS. Falscher Statustext scheiterte in `npm run test:web` und Gesamtlauf. Erwartete 99 statt zwei Aufrufe scheiterten im nativen Teil trotz grüner Webtests |
| QA-28-1/2 | `npm run test:shared`, OpenAPI und JSON Schema | PASS. Status UP erforderlich, defekter Verweis auf Missing erkannt, Original gültig |
| LOG-7-1/2/5/6 | Java und TypeScript, [gemeinsame Fälle](../contracts/README.md) mit `npm run verify` | PASS. Beide Quellen, 1 und 20 Ereignisse gültig. Übergröße, 0, 21, Duplikatschlüssel, Metadaten und unerlaubte Felder abgewiesen. Antwortbeispiele einschließlich 204 und Retry-After geprüft |
| LOG-7-3/4 | [Referenzerzeuger und Client](../packages/api/contracts.spec.ts), CorrelationFilterTest | PASS. Synthetischer Fehlertext ausgeschlossen, IDs beim Bündeln erhalten, gültige Einzelkennung übernommen und ungültige ersetzt. Produktiver Versand und Annahme folgen separat |
| M1, M2 | TSX, Metro und Jest mit `npm run build` und `npm run test:android` | [Android-Nachweise einschließlich TalkBack](android.md) |
| QA-31-1/2 | [Playwright](../e2e/admin.spec.mjs), `npm run test:smoke` und `npm run test:e2e` | Chromium über Vite gegen Spring Boot. Bereit, Ausfall, manuell erneut bereit. Falsches Proxyziel mit /broken scheitert und liefert die bereinigte HTTP-Folge |
| QA-31-3 | [Installierte App und Chromium](android.md) mit `SMARTPANTRY_ANDROID_E2E=1` | PASS. Beide Clients zeigten gegen dasselbe Spring Boot Erfolg, Ausfall und Erfolg nach Neustart. Bei getrennter ADB-Verbindung scheiterte nur Android. Der Ablauf steht für #48 bereit |

Die Apps besitzen keine öffentlichen Exporte. Der gemeinsame Einstieg
`@smartpantry/api` stellt Healthcheck und Korrelation bereit. Das Web nutzt
`@smartpantry/design-system`, Android dessen Export `/native`.
Die Importprüfung fordert den Einstieg und beide TSX-Module explizit.
Der alte Cache-Eintrag in der Git-Ignorierliste schützt bestehende Arbeitsbäume.
Die lokalen Prüfungen sind keine Freigabe. PIT, Stryker, vollständige
Geräteprüfung und CI-Automatisierung gehören zu späteren Tickets.
