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

Für #38 stehen der tatsächliche Push und die Gegenproben auf GitHub Actions
noch aus. Die lokale Prüfung belegt keine Releasefreigabe.
