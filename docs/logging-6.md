# Lokale Abnahme der Logging-Infrastruktur

Stand 27.12.2026 für [Epic #6](https://github.com/MatthiasBurger-Coder/SmartPantry/issues/6).
Produktquellen aus `67bd1822df2f6598c4962889b49da32e9bda2eff` mit lokalen
Änderungen an Testbrücke, Prüfungen und Dokumentation. Die acht Untertickets
sind geschlossen. Der [Push-Lauf](https://github.com/MatthiasBurger-Coder/SmartPantry/actions/runs/52134524534)
enthielt nur `check` und `postgres`. Die [früheren Belege](logging-4.md)
beziehen sich auf einen älteren Stand.

## Aufbau und Prüfumfang

Isolierte Kopie unter Ubuntu in WSL, Node 24.19.0, Docker Compose,
JDK 25 für Spring Boot, PostgreSQL 18, Playwright 1.66.1 mit Chrome for
Testing 161.0.8219.4 (Headless Shell). Android 13 x86_64 mit Google APIs,
eigenem frischen Emulator, Windows-ADB und eingebettetem Bundle ohne Metro.
Ausschließlich synthetische Daten.

| Kriterium und Risiko | Prüfung und Ergebnis |
| --- | --- |
| LOG-6-1 · #7, #11 · Datenabfluss und falsche Zuordnung | Gemeinsame [Vertragsfälle](../contracts/README.md), API-, Provider- und Korrelationstests bestanden. Beide Webfälle mit und ohne Export bestanden. |
| LOG-6-2 · #8, #9 · Ausfall oder Überlastung | JUnit einschließlich OutputTest, HttpTest und RequestLoggingTest bestanden. Rotation und Bereinigung bei Leerlauf und Neustart, Exportausfall, gemeinsames IP-Budget, atomare Annahme und Duplikate geprüft. |
| LOG-6-2 · #10, #12 · Verlust oder unbeschränkte Wiederholung | Vitest und Jest prüften Reihenfolge, Überlauf, Fristen, begrenzte Versuche, SQLite und RAM-Ersatz. |
| LOG-6-3 · #13 · unerlaubte Abhängigkeiten | ArchUnit, dependency-cruiser, Logging-Regeln und Gegenproben bestanden. |
| LOG-6-4 · #14 · unvollständige Nachweise | Die Tests der [CI-Auswahl](ci.md) prüften PR, Nacht- und Releaseplanung. Ein fehlender Android-Beleg sperrt die Logging-Prüfung auch bei grünen Webtests. Die Migrationsabnahme bleibt separat. |

Nach `npm ci` im Projektstamm bestanden `npm test` (26 Node, 30 Admin,
115 gemeinsame Tests, 32 Android und Importprüfung), `npm run build`
einschließlich TSX und Metro sowie
`docker compose run --rm --no-deps backend-test ./gradlew --no-daemon --max-workers=2 test`
(82 JUnit, keine übersprungen). Für den Weblauf
`npx playwright test e2e/logging.spec.mjs --forbid-only` verwenden.

## Android und Chrome gemeinsam prüfen

Für den [Offline-Build](android.md) JDK 21 und Android SDK einrichten.
In einer separaten Kopie unter `apps/mobile` ausführen und die erzeugte
APK vor dem nächsten Build separat aufbewahren.

```bash
export EXPO_PUBLIC_DIAGNOSTICS=1 EXPO_PUBLIC_LOCAL_TEST=1
export EXPO_PUBLIC_API_URL=http://127.0.0.1:28080 SMARTPANTRY_BUILD=3
npx expo prebuild --platform android --no-install
(cd android && ./gradlew --no-daemon --max-workers=2 -PreactNativeArchitectures=x86_64 assembleRelease)
```

Diese APK frisch installieren. Im Projektstamm `ANDROID_SERIAL` und `ADB`
wie in der [Android-Anleitung](android.md) setzen. Der erste Lauf scheiterte,
weil ein anderer Testserver auf Port 38081 ebenfalls einen erfolgreichen
Healthcheck lieferte. Die Brücke prüft nun zuerst ihre eigene Sitzung.
Der Portkonflikt ist in [windows-bridge.test.mjs](../scripts/windows-bridge.test.mjs)
abgedeckt. Für die Wiederholung blieb der andere Server unverändert.

```bash
SMARTPANTRY_ANDROID_TEST_PORT=38096 SMARTPANTRY_ANDROID_E2E=1 \
  npx playwright test e2e/logging.spec.mjs --grep Korrelation --forbid-only
```

**LOG-6-1 bis 3 · #14 bestanden**. Der gemeinsame Lauf dauerte 3,3 Minuten.
Sieben verschiedene Anfragen erzeugten je einen zugehörigen Serverfehler.
Drei angenommene Clientereignisse erschienen jeweils einmal als
`trusted: false` in stdout und im Testexport. Bei verlorener Bestätigung
sendete jeder Client zweimal dieselbe ID. Bei 503 und Timeout endete der
Versand jeweils nach vier Versuchen. Der zusätzliche Healthcheck blieb
erfolgreich. Nach Offline-Neustart und zwei Vordergrundwechseln übertrug
Android nur den gültigen Eintrag und entfernte ihn nach HTTP 204.
Die vier synthetischen Marker fehlten an den geprüften Stationen und bei
der Nachsuche in den Laufprotokollen und Playwright-Ausgaben.
Eine erneute Gegenprobe mit belegtem Port 38081 wies den fremden Dienst
vor der ADB-Weiterleitung ab.

## Getrennte Laufzeitproben

Nur in einer entbehrlichen Testkopie die [Testoberfläche](../e2e/logging/RuntimeProbe.tsx.in)
als `apps/mobile/src/App.tsx` einsetzen und obigen Build mit
`SMARTPANTRY_BUILD=2` wiederholen. Die Testoberfläche löst absichtlich
einen Prozessabbruch aus. Beide APKs enthalten den gleichen Provider
und dieselbe SQLite-Implementierung. Die beiden Markerpräfixe kamen im
Testbundle zweimal und im regulären Bundle keinmal vor.

| APK | SHA-256 |
| --- | --- |
| 0.1.2 mit Fehlerauslösern | `cbe0643ae80bb03ee06c717ac936e8ea4ced3855727aa50dd3d771c56b7e6493` |
| 0.1.3 mit Diagnoseansicht | `2ec220095c1fbadd907eb5b782aea53319ea59e075584c6a54bd914fa0b3afef` |

In einem frischen Testprofil Version 2 installieren, Flugmodus aktivieren,
WLAN abschalten und im Projektstamm `node e2e/logging/runtime.mjs` starten.
Die [Prüfung](../e2e/logging/runtime.mjs) löst beide Fehler über echte
Schaltflächen aus und vergleicht den Puffer vor und nach jedem Kaltstart.
Sie prüft die Datenbank einschließlich vorhandener Journale auf die Marker.

**LOG-6-4 · #11 bestanden**. Die Auswahl der Schaltflächen berücksichtigt
die Großschreibung von React Native. Die unbehandelte Promise-Ablehnung
ergab genau ein `UNHANDLED_REJECTION`, die ungefangene Ausnahme genau
ein `UI_ERROR` mit eigener ID. Beide überstanden den Kaltstart unverändert,
ohne Versandversuch und ohne Fehlertext in SQLite. Die separate Prüfung
endet am Puffer. Den Transport prüfte der gemeinsame Lauf mit API-Fehlern.

## Update, Sicherung und Geräteübertragung

**LOG-6-2 und 4 · #12 bestanden**. Im selben Offline-Profil die App
anhalten und die beiden Einträge wie im [SQLite-Versuch](speicher-4.md)
mit einem bzw. zwei verbrauchten Versuchen und zwei verschiedenen
Wartefristen zehn Minuten in der Zukunft versehen. Drei Kopien mit
eigenen IDs und jeweils vier Versuchen, Einfügezeit null oder Quelle
`WEB` ergänzen. Alle fünf Zeilen nachlesen. Nach `adb install -r` der
Version 3 und Kaltstart blieben beide gültigen Zeilen in Reihenfolge
einschließlich aller Metadaten gleich. Hinzu kam ausschließlich der
erwartete Fehler des neuen Offline-Healthchecks.

Manifest und Ressourcen der APK mit `aapt dump xmltree` und
`aapt2 dump resources` geprüft. Die kompilierten Regeln schließen
`SQLite/telemetry` für Full Backup, Cloud Backup und Gerätetransfer aus.
Für die [beiden lokalen Wiederherstellungen](speicher-4.md#lokale-sicherung-und-geräteübertragung)
die App mit Home in den Hintergrund schicken. Beim ersten Versuch mit
`force-stop` verweigerte Android trotz erfolgreichem Gesamtergebnis die
Sicherung des Pakets. Nur ein expliziter Erfolg für `de.smartpantry.mobile`
und die wiederhergestellte Kontrollmarkierung zählen.

Mit `is_device_transfer=false` und `true` meldete das Paket jeweils
`Success` und die Wiederherstellung `restoreFinished: 0`. Die jeweilige
Kontrolldatei kehrte zurück. Der Telemetrieordner einschließlich Datenbank
und synthetischer Nebenfiles fehlte vollständig. Der Android-Testtransport
simuliert beide Modi. Ein physisches Zweitgerät und ein externer Cloud-Dienst
waren nicht beteiligt.

## Abnahmegrenze

Die lokalen Prüfungen für LOG-6-1 bis 4 bestanden. Für den formalen Abschluss
dieses Protokoll mit dem [CI-Bericht](ci.md) und den geprüften manuellen
Verweisen für denselben Kandidaten abgleichen. Die zugehörigen Läufe und
den geprüften Commit im Pull Request zu #6 festhalten. PR-Auswahl, Nachtlauf
und Releaseprobe wurden lokal als Plan geprüft. Eine Releasefreigabe liegt
außerhalb dieser Abnahme.
