# Sprint 2 – Android, Spring Boot und Prüfungen bei Push

Arbeitsbeginn am 27.12.2026 auf Basis von `9acb48f`. Die Termine in
[Planung #15](https://github.com/MatthiasBurger-Coder/SmartPantry/issues/15)
bleiben unverändert. Transport und Statusansicht waren bereits integriert.
Die Änderungen in `fe315e0` erweitern ihre Tests. `3ea6edc` ergänzt die
[gemeinsame Auswahl](../scripts/check.mjs) und den [Push-Workflow](../.github/workflows/push.yml).

## Lokal prüfen

Nach `npm ci` im Projektstamm `npm run check` starten. Für Backend-Prüfungen
muss Docker mit Compose laufen. Der Aufruf berücksichtigt alle Änderungen
gegen HEAD einschließlich neuer, nicht ignorierter Dateien. Für einen
Push-Vergleich im sauberen Arbeitsbaum `npm run check -- <Basis-SHA>` mit
der vollständigen vorherigen Commit-ID verwenden. GitHub Actions übergibt
dazu den Stand vor dem Push.

Node und Importgrenzen laufen immer. Änderungen in einer App wählen zusätzlich
deren Tests, Android auch die TSX-Prüfung. Gemeinsame Pakete wählen beide
Oberflächen und Vertragstests. Unbekannte Pfade, eine fehlende Push-Basis
und ein leerer Diff führen zum vollständigen Lauf. Ein Fehler lässt den
Gesamtlauf scheitern, weitere ausgewählte Prüfungen liefern trotzdem Ergebnisse.

## Nachweise für den Code von 3ea6edc

WSL2, Node 24.19.0, npm 11.17.0, Java 25 im Container, synthetische Daten.
`npm run check` bestand mit 12 Node-, 43 Vertrags-, 3 Web-, 10 Android-
und 67 JUnit-Tests einschließlich ArchUnit sowie TSX und Importgrenzen.

| Kriterium | Risiko und erwartetes Verhalten | Ergebnis |
| --- | --- | --- |
| QA-23-1 | Eine fehlende native Suite darf keinen Erfolg melden | Expo und Statusansicht vorhanden. `npm run test:android` führte zwei Jest-Suiten aus. Die frühere Angular-Übergangsregel entfällt. |
| QA-23-2 | Netzfehler muss über die zugängliche Aktion behebbar sein | [Komponententest](../apps/mobile/src/Connection.test.tsx) bestand. Ohne Handler in isolierter Kopie nur ein statt zwei Aufrufen. Nach Rücknahme alle sechs Komponentenfälle grün. |
| QA-23-3 | Mehrfachtippen und verspätete Antwort dürfen den Erfolg nicht ändern | Deaktivierte Aktion, ein Aufruf bis 4999 ms, Abbruch nach 5000 ms, nach manueller Wiederholung zwei Aufrufe und stabiler Erfolg. |
| M3.1–2 | Falsche Basis, HTML und verspäteter Erfolg dürfen keine Bereitschaft vortäuschen | Vier [Transportfälle](../apps/mobile/src/backend.test.tsx) bestanden einschließlich der Abbruchgrenze. |
| M3.4 | Weiterleitung muss in beiden Richtungen funktionieren | Fünf [Brückentests](../scripts/windows-bridge.test.mjs) bestanden. Ohne Rückleitung scheiterte die isolierte Gegenprobe. `npm run bridge:check` erreichte 35173 und 38080. |
| M3.3 und M3.5 | Chrome und App erreichen denselben Server und erholen sich nach Neustart | Kein Emulator verbunden. [Gerätelauf auf e143331](android.md#chrome-im-android-emulator--46) bleibt historisch. Der Transportcode ist unverändert. |
| QA-38-1 | Lokale und Push-Auswahl dürfen keine betroffene App übergehen | [Auswahltests](../scripts/check.test.mjs) bestanden. Im isolierten Git-Repository mit simulierten npm-Aufrufen ergaben neue und anschließend eingecheckte Dateien identische Befehlslisten für Android, Paket und unbekannten Pfad mit 4, 6 und 7 Prüfungen. |
| QA-38-2 | Falsche Assertion und leere Auswahl müssen fehlschlagen | Isolierter Node-Lauf mit falscher Assertion rot, korrigiert 1/1 grün, ohne Tests rot. Leere Befehlsliste löst Fehler aus. |
| QA-38-3 | Ein erfolgreicher Webbuild darf einen nativen Typfehler nicht verdecken | `npm run build -w @smartpantry/admin` bestand. In isolierter Kopie erkannte `tsc --noEmit` eine Zeichenkette für das boolesche demo-Prop mit TS2322. Nach Korrektur grün. |

## Integration und Gegenproben auf dem Sprint-Branch

Der [Push von 3d6ae24](https://github.com/MatthiasBurger-Coder/SmartPantry/actions/runs/52033374521)
bestand auf GitHub Actions. Der Job `check` führte alle sieben Prüfungen aus.
Die isolierten Kindprozesse in `node scripts/check-regressions.mjs` meldeten für
falsche Assertion und fehlende Tests jeweils Exit 1, korrigiert Exit 0.
Der falsche Prop-Typ führte zu TS2322. Der Job `postgres` bestätigte
[beide PostgreSQL-Umgebungen](testcontainers.md) mit je elf Fällen. Auch
lokal schlug der Lauf ohne Docker-Socket gezielt fehl. Nach dem erzwungenen
Fehler im Katalogtest blieb keine markierte Instanz übrig.

### Vertrag und Administration

Die folgenden lokalen Messungen verwenden Linux, Node 24.19.0, npm 11.17.0
und synthetische Daten. Der [Backend-Bericht](qa-backend.md) zu `407130b`
enthält #8, #19 und #35. Das [gemeinsame Logging](logging.md) in `3eaae8a`
prüft #10 mit einem kontrollierten Transport.

| Kriterium | Risiko und Soll | Ausführung und Ergebnis |
| --- | --- | --- |
| QA-29-1/2 · `1796a9f` | Bei Drift müssen Operation und fehlendes Feld erkennbar sein. | `docker compose run --rm --no-deps backend-test ./gradlew --no-daemon test --tests '*HealthMvcTest'` bestand. [MockMvc](../apps/backend/src/test/java/de/smartpantry/HealthMvcTest.java) lieferte 200 und JSON. Gegenproben mit 201, HTML und fehlendem status abgewiesen. Fehlermeldung enthält GET /api/health und status. |
| QA-30-1–3 · `1796a9f` | Nur eine erfolgreiche Antwort mit UP ist bereit. Kein Rückgriff auf den Webproxy bei ungültiger Android-Basis. | `npm run test:shared` und `npm run test:android` bestanden. Im isolierten OpenAPI-Dokument status in Schema und Beispiel in state umbenannt. Zwei der sieben Fälle in [health.spec.ts](../packages/api/health.spec.ts) wurden rot, nach Wiederherstellung alle grün. Android nutzt dasselbe Beispiel und prüft Zieladresse und ungültige Konfiguration separat. |
| QA-22-1/2 · `da72252` | Ladezustand, Fehler und Erfolg eindeutig anzeigen. Ein Klick löst eine neue Prüfung aus. | `npm run test:web` bestand. [Testing Library](../apps/admin/src/Administration.spec.jsx) erkannte einen isoliert abgetrennten Handler am fehlenden Erfolg. Nach Wiederherstellung sieben Webfälle grün. |

### Abdeckung und Mutation

QA-21 auf `3eaae8a` mit `npm run coverage` und Vitest 5.1.2.
Die [V8-Auswahl](../vitest.config.mjs) erfasst auch nicht importierte Quellen.
Tests, Typdeklarationen, Abhängigkeiten und generierte Dateien zählen nicht
zur selbst geschriebenen Laufzeitlogik. Das Design-System besteht aus CSS
und JSON und besitzt hier keine ausführbaren JS-Zeilen.

| Bereich | Zeilen | Zweige |
| --- | ---: | ---: |
| Administration | 15/17 | 13/14 |
| Gemeinsame API | 25/27 | 11/13 |
| Logging | 121/121 | 119/119 |

Die isolierte Kontrollquelle blieb mit 0/1 Zeilen sichtbar, ihre generierte
Kopie fehlte wie vorgesehen. Mit dem zusätzlichen Test für den Fokus nach
Netzfehler stieg die Zweigabdeckung in Administration.jsx von 7/10 auf 9/10.
Der Web-Einstieg main.jsx bleibt ungedeckt. Auf Android ergab
`npm run coverage:android` mit Jest und jest-expo für src separat
71,05 % Zeilen und 72,41 % Zweige. App.tsx blieb ungedeckt.
Die Messung betrifft zehn Tests, keine Gerätesitzung.

QA-25 auf `2b49b84` mit `npm run mutation`. StrykerJS 10.2.0 und Vitest
prüften in zwei Sekunden sechs Mutanten des Health-Ausdrucks und sieben
der Statusfunktion. Alle 13 wurden getötet, darunter die Umkehrung des
UP-Vergleichs. Keine überlebenden oder ungedeckten Mutanten und keine
Timeouts. Die 100 % gelten nur für diesen [Ausschnitt](../stryker.config.json).
Der Vitest-Pilot führt die native Jest-Suite nicht aus. Für Android gibt
es keinen Mutationswert. Beim ersten parallelen Lauf verschwand eine
temporäre V8-Datei während des Kopierens. Nach Ausschluss der Ausgaben
bestanden Abdeckung und Mutation gleichzeitig.

### Browser-BDD für #36

QA-36-1–3 auf der Administration aus `da72252`. Zwei isolierte
Chromium-Tests starteten mit Erfolg, unterbrachen die Health-Anfrage,
prüften den Fehler und stellten die Verbindung für die manuelle
Wiederholung wieder her. Ohne Klickhandler scheiterten beide am fehlenden
Fehlerstatus. Nach Rücknahme bestanden Playwright direkt in 339 ms und
playwright-bdd 10.0.0 in 556 ms. Einzelmessung ohne Startzeit des Browsers.

Der Feature-Text benannte die Schritte gut lesbar. Die Diagnose verwies
zusätzlich auf die erzeugte Spec und die Schrittdefinition. Die direkte
Variante zeigte sofort die fehlerhafte Erwartung im Test. Ohne zusätzlichen
Fehlerfund rechtfertigen Feature-Datei, fünf Schritte und Generierung keinen
zweiten Pflichtlauf. Es bleibt beim [Playwright-Test](../e2e/admin.spec.mjs)
mit echtem Backend über `npm run test:smoke`. Android wird separat geprüft.

## Zusammenführung

Der [CI-Lauf zu 3eaae8a](https://github.com/MatthiasBurger-Coder/SmartPantry/actions/runs/52034083338)
bestand mit 12 Node-, 66 Paket-, 7 Web-, 10 Android- und 73 JUnit-Tests.
Hinzu kamen die Architektur- und Typprüfungen, die isolierten Gegenproben und
je elf PostgreSQL-Fälle unter Compose und Testcontainers. Lokal bestand
`npm run test:smoke` mit Chromium und Spring Boot in 43,3 Sekunden.
Dieser Test umfasste den Ausfall und die manuelle Wiederholung im Browser.

### Sichtbelege zu #32–34

Die [Oberflächenprüfung](qa-ui.md) bezieht sich auf `da72252`. Das einzige
Tabziel ist die Aktion „Erneut prüfen“. Die Aufnahmen zeigen die Kontur
vor dem Auslösen und nach dem Statuswechsel. Eine fachliche Sichtfreigabe
für einen späteren Release lässt sich daraus nicht ableiten.

| Design und Taste | Fehler | Erfolg |
| --- | --- | --- |
| Hell, Enter | [vorher](fokus/light-Enter-vorher.png) | [nachher](fokus/light-Enter-nachher.png) |
| Hell, Leertaste | [vorher](fokus/light-Space-vorher.png) | [nachher](fokus/light-Space-nachher.png) |
| Dunkel, Enter | [vorher](fokus/dark-Enter-vorher.png) | [nachher](fokus/dark-Enter-nachher.png) |
| Dunkel, Leertaste | [vorher](fokus/dark-Space-vorher.png) | [nachher](fokus/dark-Space-nachher.png) |

QA-33-4 hatte eine eigene native Gegenprobe in einer isolierten Kopie.
Nach Entfernen des Textes aus dem Pressable in Connection.tsx scheiterte
`npm test -w @smartpantry/mobile -- Connection.test.tsx -t QA-23-3`
an der fehlenden benannten, gesperrten Schaltfläche. Nach der Rücknahme
bestanden alle zehn Jest-Tests. Der Nachweis ist unabhängig von axe.

Für #34 bestätigte ein zweiter Agent im [Sichtbericht](fokus/review.md)
alle vier Webfälle. Auf dem [Android-Emulator](qa-ui.md) löste der
TalkBack-Doppeltipp je Design genau eine Wiederholung aus. Der Fokus blieb
während des Wartens und nach dem Erfolg auf der Aktion. Die Prüfungen
umfassten die TalkBack-Diagnose und Bilder. Eine Hörprobe fand nicht statt.

Bei der Abhängigkeitsprüfung wurde für den Stryker-Hilfsclient
`typed-rest-client` die transitive Abhängigkeit `qs` auf 6.17.2 gesetzt.
Nach `npm ci` in einer frischen Kopie von `f86b701` bestanden die 13
Mutationsfälle erneut. `npm audit --package-lock-only` meldete 22 mittlere
und vier hohe Befunde gegenüber 20 mittleren und fünf hohen auf `9acb48f`.
Die zwei zusätzlichen mittleren Paketmeldungen betreffen Stryker über
minimatch. Eine vollständige Bereinigung der Abhängigkeiten steht aus.
