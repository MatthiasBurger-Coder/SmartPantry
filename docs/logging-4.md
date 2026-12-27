# Sprint 4 · Fehlerweg bis Spring Boot

[#14 v4](https://github.com/MatthiasBurger-Coder/SmartPantry/issues/14) gehört
zu [#6](https://github.com/MatthiasBurger-Coder/SmartPantry/issues/6).
[Sprint 3](sprint-3.md) prüfte die Komponenten getrennt. Der neue
[Playwright-Test](../e2e/logging.spec.mjs) verfolgt die Anfrage vom Client
bis zu einer eigenen Spring-Boot-Instanz mit PostgreSQL 18. Nur der
[Testcontainer](../e2e/logging/compose.yaml) lädt den Fehler-Controller.
Die App erhält keine Debug-Route.

## Wiederholen

Für den aktuellen Stand die [lokale Abnahme von #6](logging-6.md) beachten.
Seit Einführung der Anmeldung beim Bau der Test-APK zusätzlich
`EXPO_PUBLIC_DIAGNOSTICS=1` setzen. Sonst öffnet der Kaltstart die Anmeldung.
Bei belegtem Windows-Port vor dem Lauf einen freien Port über
`SMARTPANTRY_ANDROID_TEST_PORT` wählen. Der Standard bleibt 38081.

Mit Node 24, npm ci, Docker Compose und Playwright im Projektstamm ausführen.
Die Ports 25174, 28081 und 28083 müssen frei sein. Auf Windows mit WSL
zusätzlich den gewählten Port für die [ADB-Brücke](android.md) freihalten.
Für den gemeinsamen Lauf einen reservierten Android-13-Testemulator mit
Google-APIs-Image, su 0, sqlite3 und frischer [Offline-APK](android.md)
für Loopback 28080 verwenden. Flugmodus beim Start ausschalten. Der Test
ändert vorübergehend den Netzwerkzustand und fügt der Testdatenbank eine
kurz vor dem Ablauf stehende Zeile hinzu. Bei hartem Abbruch Flugmodus, WLAN und ADB-Reverse
prüfen. Keine persönlichen Daten, keine Rohprotokolle, Traces oder Videos.

```bash
npm test -w @smartpantry/mobile -- SQLiteLogBuffer.test.tsx
npm run typecheck -w @smartpantry/mobile
npx playwright test e2e/logging.spec.mjs --forbid-only
# ANDROID_SERIAL wie in der Android-Anleitung setzen, bei Windows-ADB auch ADB
SMARTPANTRY_ANDROID_E2E=1 npx playwright test e2e/logging.spec.mjs --forbid-only
```

## Prüfumfang und Stand

Am 27.12.2026 bestand der gemeinsame Lauf mit Android und Chrome
in drei Minuten. Im ersten Anlauf verhinderte eine Zeitüberschreitung
der Windows-ADB-Brücke den Nachweis. Wiederholung nach Ende der
parallelen Gradle-Läufe mit unveränderten App- und Backend-Quellen.

Lokale Basis d3f05dc mit laufenden Teständerungen. WSL Ubuntu, Node 24.19.0,
Chrome for Testing 161.0.8219.4 (Headless Shell), Windows-ADB, Android 13
x86_64 ohne Metro. Zur parallelen Prüfung in einer separaten Kopie Ports
25184, 28084 und 38084 verwendet. Build 41 hat SHA-256
`8768fb8dc41a1534bb09d409bf9f3185b71ac53fcf611be25f96256384a6b3e9`.

* **LOG-14-1 und 3 · Doppelte Ereignisse und Ausfall** — Nach der ersten
  Annahme blieb die Antwort jeweils bis zum Timeout aus. Pro Client
  löste ein Tipp eine fehlerhafte Fachanfrage und zwei identische
  Übertragungen aus. Der warme Cache ließ genau ein Client-Ereignis je
  Korrelation zu. Bei dauerhaftem HTTP 503 und bei Timeout waren es pro
  Client und Fehlerart vier Versuche. Der zusätzliche erfolgreiche
  Healthcheck behielt HTTP 200 und denselben Antworttext.
* **LOG-14-2 · RAM** — Alle fünf Jest-Fälle und der TypeScript-Lauf bestanden.
  Bei einem Öffnungsfehler blieben ID und Ereignis im RAM erhalten. Die
  synthetischen Passwort-, Token-, Adress- und Bonfelder entfielen.
* **LOG-14-2 · Export** — Der OTLP-Export ist für diese Prüfung aktiv und
  endet im Speicher des Testcontainers. Der Test vergleicht jeden Eintrag
  mit der strukturierten Ausgabe. Die vier synthetischen Marker fehlten
  im Web-Puffer, in der Android-Datei samt vorhandenen Journalen, in der
  Telemetrie, im Export und in der Ausgabe. Sieben Serverfehler und drei
  zugehörige Client-Ereignisse mit `trusted: false` erreichten beide
  Ausgabekanäle. Die vier dauerhaft gestörten Übertragungen erreichten
  den Server erwartungsgemäß nicht.
  Im separaten Gegenlauf mit leerer Exportadresse blieb der lokale
  OTLP-Empfänger trotz verlorener Bestätigung und Wiederholung leer.
  Die strukturierte Standardausgabe enthielt das erwartete Ereignispaar.
  Beide Chromium-Fälle bestanden mit
  `npx playwright test e2e/logging.spec.mjs --forbid-only`.
  Der gemeinsame Lauf mit aktivem Export bestand erneut in 3,1 Minuten
  auf den Standardports mit Build 41. Die Suche nach den vier
  Markerpräfixen mit UUID in den beiden Laufprotokollen und den
  aufbewahrten Playwright-Ausgaben ergab keine Treffer. In beiden
  Ausgabeverzeichnissen blieb nur `.last-run.json`.
* **LOG-14-4 · Neustart** — Im Flugmodus mit abgeschaltetem WLAN blieb
  der lokale Testproxy über ADB erreichbar. Nach Prozessneustart und
  zwei Vordergrundwechseln enthielt SQLite nur noch den gültigen
  Eintrag. Der separate Healthcheck beim Start war erfolgreich. Erst
  nach Netzrückkehr traf die ursprüngliche Ereignis-ID ein. Im Puffer
  blieb sie bis zur Bestätigung und verschwand nach HTTP 204.
  Im [GitHub-Lauf](https://github.com/MatthiasBurger-Coder/SmartPantry/actions/runs/52050593035)
  fehlte der bereits abgelaufene Testeintrag einmal schon vor dem Stopp.
  Die Gegenprobe setzt die Frist nun anhand der SQLite-Uhr des Emulators.
  Nach dem Stopp müssen beide IDs vorhanden und gültig sein. Erst nach
  Ablauf der Frist und einem zweiten Nachweis beider Zeilen startet die App.
* **LOG-14-5 · Auswahl** — `node --test scripts/ci.test.mjs` prüft die
  [CI-Auswahl](ci.md). Webadapter, Android-Puffer und gemeinsamer Vertrag
  wählten jeweils Web, Android und beide. Nachtlauf und Releaseprobe
  verlangten beide Clients. Die Auswahl wurde lokal geprüft.
* **LOG-14-6 · Pflichtbelege** — Die [Android-Abnahme](abnahme-4.md)
  genügt für das Logging allein nicht. Die Gegenprobe in
  [ci.test.mjs](../scripts/ci.test.mjs) entzog jeden Pflichtbeleg einzeln.
  Fehlende Laufzeit- und Transferbelege sperrten die Auswertung trotz
  erfolgreicher Web- und Backend-Ergebnisse. Im installierten
  Paket mit `aapt dump xmltree` und `aapt2 dump resources` Manifest,
  Ressourcen-IDs und beide XML-Dateien abgeglichen. In Full Backup, Cloud
  Backup und Gerätetransfer schließt Build 41 jeweils die Domäne `file`
  mit Pfad `SQLite/telemetry` aus. Ein physischer Gerätetransfer wurde
  durch diese XML-Prüfung nicht erprobt. Im parallelen Prüflauf bestanden 80 JUnit-Fälle
  einschließlich ArchUnit, 25 Node-Tests und `npm run test:architecture`.
  Die [globalen JS-Fehler](js-fehler-4.md) ergaben jeweils genau ein
  Ereignis. Beide IDs blieben bis zur Bestätigung erhalten.
  [SQLite-Update und Sicherung](speicher-4.md) bestanden mit den
  regulären Builds 41 bis 43 und dem lokalen Android-Testtransport.
  Nach beiden Wiederherstellungen erschien die Kontrollprobe wieder.
  Die Telemetriedaten fehlten wie erwartet.
