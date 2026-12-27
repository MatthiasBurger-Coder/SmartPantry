# Sprint 4 · Globale Android-Fehler und SQLite-Update

[LOG-14-6](https://github.com/MatthiasBurger-Coder/SmartPantry/issues/14)
verlangt zwei getrennte Laufzeitproben aus [#11](https://github.com/MatthiasBurger-Coder/SmartPantry/issues/11)
und den Nachweis der Update-Regeln aus [#12](https://github.com/MatthiasBurger-Coder/SmartPantry/issues/12).
Die früheren Builds 34 und 35 aus [Sprint 3](sprint-3.md) beschreiben den
Versuchsaufbau. Für diesen Lauf stammen die Produktquellen aus
`d3f05dcf8045fe034f3c176073228b5634574171`. Lokale CI-Änderungen sind
nicht Bestandteil dieses Commits.

## Aufbau am 27.12.2026

* Android 13, API 33, x86_64, isolierter Emulator mit synthetischen Daten.
  Windows-ADB verbindet den Emulator über die [WSL-Brücke](../scripts/windows-bridge.mjs)
  mit einem Testproxy vor Spring Boot und PostgreSQL 18. Die lokale
  [Testkonfiguration](../e2e/logging/compose.yaml) nimmt den OTLP-Export
  entgegen. Beim direkten Compose-Aufruf dafür `TEST_OTLP=1` setzen.
  Die Ports sind für den parallelen Lauf getrennt.
* In einer eigenen Kopie die Paketkennung in `apps/mobile/app.json` für
  beide APKs auf `de.smartpantry.mobile.jstest` setzen. Nur für Build 44
  in `App.tsx` den Inhalt unter dem echten [LoggerProvider](../apps/mobile/src/LoggerProvider.tsx)
  durch zwei Schaltflächen ersetzen. Ihre Handler rufen nach 150 ms in
  `setTimeout` jeweils `void Promise.reject(new Error(marker))` oder
  `throw new Error(marker)` auf. Die synthetischen Texte unterscheiden
  sich. Die [globalen Handler](../apps/mobile/src/runtimeErrors.ts),
  [SQLite](../apps/mobile/src/SQLiteLogBuffer.ts) und der
  [Versand](../packages/logging/http.ts) bleiben unverändert.
  Für Build 45 die ursprüngliche `App.tsx` wiederherstellen.
* WSL mit Node 24.19.0, JDK 21 und Gradle 9.4.1. Nach `npm ci` je Build in
  `apps/mobile` die Variablen `SMARTPANTRY_BUILD`, `EXPO_PUBLIC_LOCAL_TEST=1`
  und `EXPO_PUBLIC_API_URL=http://127.0.0.1:28080` setzen. Dann
  `npx expo prebuild --platform android --no-install` und in `android`
  `./gradlew --no-daemon --max-workers=2 -PreactNativeArchitectures=x86_64 assembleRelease`
  ausführen. Die APKs enthalten das Bundle. Metro bleibt aus.

## Abnahme

Die Reihenfolge der Ereignis-IDs sowie die Anzahl pro Fehlerart müssen
über Neustart, Update, HTTP, Standardausgabe und Export übereinstimmen.
Fehlt eine Fehlerart oder wird sie mehrfach erfasst, sperrt LOG-11-6 die
Abnahme. Rohtexte, Datenbankdateien und APKs gehören nicht in den Bericht.

| Risiko und Prüfschritt | Beobachtung auf dem Emulator |
| --- | --- |
| LOG-11-5 · `adb install` für Build 44, Flugmodus aktiv, WLAN aus. Bei leerem SQLite-Puffer die Promise-Ablehnung auslösen. | Genau ein `UNHANDLED_REJECTION`. Nach einem Kaltstart mit `am force-stop` und `am start -W` war der Eintrag unverändert. |
| LOG-11-5 · Im zweiten Start die ungefangene Ausnahme auslösen. | Der Prozess endete. Genau ein `UI_ERROR` kam mit eigener ID hinzu. Nach erneutem Kaltstart waren beide Einträge unverändert. |
| LOG-12-5 · App anhalten. Den beiden gültigen Einträgen in der synthetischen Testdatenbank je einen Versuch und dieselbe fällige Wiederholungszeit geben. Drei Kopien mit neuen IDs ergänzen, jeweils mit unbekanntem Code, Einfügezeit null oder vier Versuchen. Fünf Zeilen im JSON-Puffer nachlesen. | Nach `adb install -r` von Build 45 und Offline-Start blieben genau die beiden gültigen Ereignisse in Reihenfolge erhalten. IDs, Zeitstempel, Einfügezeiten, Versuchszähler und Fristen stimmten mit dem vorbereiteten Stand überein. Kein Versand im Flugmodus. |
| LOG-14-6 · Verbindung wiederherstellen und die Antwort des Servers im Proxy bis zur erneuten SQLite-Prüfung zurückhalten. | Ein HTTP-Batch mit zwei Ereignissen. Vor Weitergabe der 204 waren beide noch vorhanden, danach war die Warteschlange leer. Spring Boot und der OTLP-Empfänger meldeten beide IDs genau einmal in derselben Reihenfolge mit `source=MOBILE` und `trusted=false`. |
| Vertraulichkeit · Beide Fehlertexte mit synthetischen Markern versehen. Über ADB `sqlite3` und die Rohdateien `events.db*` einschließlich vorhandener Journale prüfen. Im Proxy Header und Inhalt und am Backend Standardausgabe und Export vergleichen. | An allen geprüften Stellen blieben die Marker aus. Der Abgleich der eingebetteten Bundles ergab zwei Vorkommen des Markerpräfixes im Testbuild 44 und null im Folgepaket 45. |

`apksigner verify --print-certs` bestätigte dasselbe Signaturzertifikat,
`dumpsys package` die beiden installierten Versionen. SHA-256 der APKs

| Testbuild | SHA-256 |
| --- | --- |
| 44 | `ec4349b130bad58b1d5521c0bd4f4f339ee3bfc40c26bab21f07663fda364b9c` |
| 45 | `46d894ad86a09b8382d72f0d868293c8d79e85395bc4431340d93c193eeb1add` |

Der Lauf belegt die beiden JavaScript-Fehlerarten und den lokalen
Updatepfad für das isolierte Paket mit Hermes. Native Abstürze, eine
Wiederherstellung aus einer Sicherung, Gerätetransfer und die Gesamtprüfung
eines Release-Commits sind damit nicht geprüft. Nach dem Lauf wurden das
Testpaket, die ADB-Weiterleitung und die isolierten Testcontainer entfernt.
