# Android entwickeln, installieren und prüfen

Die [Expo-App](../apps/mobile/src/App.tsx) fragt Spring Boot direkt ab. Der [native Adapter](../apps/mobile/src/backend.ts) ergänzt den relativen Pfad `/api/health` um den konfigurierten Ursprung. Der [API-Client](../packages/api/index.js) prüft HTTP-Erfolg und `status: UP`. Die Administration in Chrome nutzt ihren eigenen Proxy. Die bisherige mobile Web-App hat keinen Anteil am Android-Start. Es findet keine Übernahme lokaler Browserdaten statt.

## Einstieg im frischen Checkout

Im Projektstamm nach der [Einrichtung](../README.md) mit `npm ci` beginnen.
Bei getrennten Windows- und Linux-Installationen einen eigenen Checkout pro
System verwenden. Für WSL die npm-Befehle in Ubuntu ausführen, die Befehle
für den Windows-Emulator in PowerShell. Ein eigenes Testprofil verwenden.
Bei mehreren Geräten in **jedem** ADB-Terminal die Seriennummer aus
`adb devices` auswählen, etwa mit `$env:ANDROID_SERIAL = 'emulator-5586'`
oder `export ANDROID_SERIAL=emulator-5586`.

1. In WSL in getrennten Terminals `npm run backend` und `npm run admin`
   starten. Nach dem Systemstart `npm run bridge:check` ausführen und
   in Windows-Chrome [die Verbindungsprüfung](http://127.0.0.1:35173/diagnose) öffnen.
   Die Anzeige muss „Server bereit“ melden.
2. Die Backend-Verbindung nach der Tabelle unten einrichten. Für Änderungen
   an TSX die Debug-APK bauen, Metro starten und den
   [Windows-Emulator verbinden](#windows-emulator-mit-metro-in-wsl).
   Metro liefert den aktuellen Code. `npm run build` erzeugt separat
   `apps/admin/dist/index.html` und ein Android-Bundle ohne installierbare APK.
3. Für den Umstieg und den Offline-Test stattdessen die
   [eigenständige Testinstallation](#eigenständige-android-testinstallation-ab-sprint-3)
   verwenden. Die installierbare Datei heißt
   `apps/mobile/android/app/build/outputs/apk/release/app-release.apk`.
   In einem neuen Profil installieren. Bei Updates die bisherige Signatur
   beibehalten und eine höhere freie Buildnummer wählen.

## Serveradresse auswählen

Die Adresse gilt aus Sicht der App. Für einen lokalen Debug-Lauf in der Shell vor dem Metro-Start `export EXPO_PUBLIC_API_URL=http://127.0.0.1:28080` setzen. In PowerShell lautet der Befehl `$env:EXPO_PUBLIC_API_URL = 'http://127.0.0.1:28080'`. Metro übernimmt die Einstellung ins JavaScript. Nach Änderungen den Entwicklungsserver neu starten und die App neu laden.

| Umgebung | Backend starten | ADB-Befehl für die Backend-Verbindung |
| --- | --- | --- |
| Backend und ADB im selben System | `npm run backend` | `adb reverse tcp:28080 tcp:28080` |
| Spring Boot in WSL und ADB unter Windows | `npm run backend` in WSL | `adb reverse tcp:28080 tcp:38080` in Windows |

Für reguläre Bundles eine HTTPS-Adresse mit optionalem Port ohne Anmeldedaten, Pfad, Abfrage oder Fragment angeben. Die Adresse ist öffentlich im Bundle enthalten. HTTP über Loopback ist für Entwicklung und explizite lokale Testbuilds erlaubt. Bei fehlender oder ungültiger Adresse meldet die App „Serveradresse fehlt oder ist ungültig“ und sendet keine Anfrage. Eine gültige, aber unerreichbare Adresse führt zu „Server nicht verfügbar“. Nach dem Start des Backends mit „Erneut prüfen“ wiederholen.

Für die kontrollierte Vorführung aus [#45](https://github.com/MatthiasBurger-Coder/SmartPantry/issues/45) den Server mit `EXPO_PUBLIC_DEMO=1 npm run mobile` oder `EXPO_PUBLIC_DEMO=1 npm run mobile:wsl` starten. Diese Auswahl hat Vorrang vor der Serveradresse. Der erste Aufruf schlägt nach 750 ms fehl. Nach „Erneut prüfen“ folgt eine erfolgreiche Antwort. Der Hinweis „Demo“ bleibt sichtbar. Für den echten Lauf `EXPO_PUBLIC_DEMO` wieder entfernen.

## Entwicklung unter Linux oder WSL

Im Projektstamm mit Node 24.19 und npm 11 einmal `npm ci` ausführen. Der [Workspace](../apps/mobile/package.json) verwendet Expo SDK 58, React Native 0.88.2 und React 19.3.0. Mit `npm exec -w @smartpantry/mobile -- expo install --check` den Versionssatz prüfen. Das Jest-Preset für Android lädt die React-Instanz des mobilen Workspace auch für den gemeinsam installierten Test-Renderer.

| Befehl im Projektstamm | Ergebnis |
| --- | --- |
| `npm run mobile` | Lokaler Metro-Entwicklungsserver auf dem ersten freien Port ab 8081 |
| `npm run typecheck -w @smartpantry/mobile` | TSX-Typprüfung einschließlich Tests |
| `npm test -w @smartpantry/mobile` | Native Komponentenfälle mit Jest und React Native Testing Library |
| `npm run build` | Admin-Webbuild und Android-Bundle in `apps/mobile/dist/_expo/static/js/android/` |
| `npm run apk -w @smartpantry/mobile` | Generiert das Android-Projekt und baut die Debug-APK in `apps/mobile/android/app/build/outputs/apk/debug/app-debug.apk` |

Für die APK ein lokales JDK 21 über `JAVA_HOME` bereitstellen. Für den React-Native-Gradle-Plugin-Build wird zusätzlich eine JDK-17-Toolchain benötigt. Gradle kann sie beim ersten Build automatisch herunterladen. `java -version` im Android-Terminal prüfen. Das Backend nutzt ein separates JDK 25. Für die Android-Werkzeuge `ANDROID_HOME` auf das SDK des Buildsystems setzen und dessen `platform-tools` in den Suchpfad aufnehmen. Unter WSL für den Build Linux-Werkzeuge verwenden. Die Versionsvorgaben kommen aus dem installierten React-Native-Katalog und dem Expo-Prebuild. Android SDK-Plattform 37 (`platforms;android-37.0`), Build-Tools 36.0.0 und 37.0.0, NDK 27.1.12297006 und CMake 3.22.1 im SDK Manager bereitstellen. Der generierte Gradle Wrapper verwendet 9.4.1.

Für den Debug-Start einen Emulator im selben ADB-Kontext starten und mit `adb devices` prüfen. Danach folgende Befehle in einem zweiten Terminal bei laufendem Metro ausführen.

```bash
adb reverse tcp:8081 tcp:8081
adb install -r apps/mobile/android/app/build/outputs/apk/debug/app-debug.apk
adb shell am start -n de.smartpantry.mobile/.MainActivity
```

Ist Port 8081 auf dem Rechner belegt, beim zweiten Port in `adb reverse` den von Metro gemeldeten Port einsetzen, beispielsweise `adb reverse tcp:8081 tcp:8082`. Der Debug-Start benötigt Metro. Für den eigenständigen Offline-Build, Updates und die Wiederherstellung siehe den Abschnitt zu Sprint 3.

Wenn die APK in WSL gebaut wurde, im Windows-Terminal die Datei über
den von `wslpath -w "$apk"` ausgegebenen Pfad installieren. Dafür in WSL
zuvor `apk` auf den **absoluten** APK-Pfad setzen, z. B.
`apk="$PWD/apps/mobile/android/app/build/outputs/apk/debug/app-debug.apk"`.
Bei einer frischen Installation `adb install "<Pfad>"` verwenden,
für ein Update `adb install -r "<Pfad>"`.

## Teststrategie für die Migration

| Risiko | Administration und gemeinsame Pakete | Android |
| --- | --- | --- |
| #20, #23, #24 · Darstellung und Transport | `npm run test:web` und `npm run test:shared` mit Vitest, für den Webtransport MSW | `npm run test:android` mit Jest, jest-expo, React Native Testing Library und kontrolliertem Transport. `npm run typecheck:android` prüft TSX. |
| #25 · fehlende Fehlererkennung | `npm run mutation` führt den Stryker-Piloten aus. | Der Vitest-Pilot erfasst die native Jest-Suite nicht. Ein eigener Mutationstest für Android steht aus. |
| #31 · Ausfall und Wiederanlauf | `npm run test:smoke` mit Chromium und Spring Boot | Mit `SMARTPANTRY_ANDROID_E2E=1` zusätzlich installierte App und ADB einbeziehen. Siehe [Ausfalltest](#gemeinsamer-ausfalltest). |
| #32–34 · Layout, Ansage und Fokus | `npx playwright test e2e/ui.spec.mjs` prüft Screenshots, axe, Tab, Eingabe- und Leertaste. Fokusbilder sichten. | Emulator, Design, Schriftfaktor und Testzustand festhalten. Bildschirmbilder sichten, Status, Sperre und Wiederholung mit TalkBack und Fokus prüfen. |

`npm run verify` umfasst die Basistests, Builds und die Gradle-Prüfung.
Die Geräteläufe und Playwright separat ausführen. Bilder vor jeder Änderung
der Referenzen sichten. Die [Projektregeln](../AGENTS.md) nennen außerdem
Zielwerkzeuge. Für die tatsächlich verfügbaren Befehle gelten die
[npm-Skripte](../package.json). Ergebnisse aus früheren Sprints sind im
Folgenden nach Ticket getrennt.

## Prüfstand zu #44 und #45

| Kriterium und Risiko | Prüfung und Befund |
| --- | --- |
| M1.1 und M1.3 · Start und Paket | `npm run mobile` meldete auf dem Ausweichport 8082 über `/status` den Wert `packager-status:running`. Der Android-Export und `expo prebuild --platform android --no-install` waren erfolgreich. APK und Installation sind im Abschnitt zum Installationsnachweis dokumentiert. |
| M1.2 · Typfehler im Einstieg | In einer isolierten Kopie `request={42}` einsetzen. `tsc --noEmit` scheitert mit TS2322 und Exit 2. Original besteht Typprüfung und Metro-Export. |
| M1.4 · Getrennte React-Versionen | Der Android-Export mit `npm run build -w @smartpantry/mobile -- --source-maps` enthielt nur die React-Instanz der App. Expo meldete kompatible Abhängigkeiten. `npm ls --all` endete mit Exit 0. |
| M2.1–3 · Bedienung und Fehlerzustände | Alle sechs [Komponentenfälle](../apps/mobile/src/Connection.test.tsx) bestanden. 503 trotz UP, DOWN, fehlender Status, ungültiges JSON, Netzfehler und Timeout führen zum Fehler. Eine verspätete Antwort ändert den Erfolg nach Wiederholung nicht. |
| M2.3 · Gegenprobe | Ohne `onPress` meldete Jest einen statt zwei Aufrufen und Exit 1. Mit Handler bestanden die Fälle erneut. |
| M2.4 · Lesbarkeit und Hilfstechniken | Tokenabgleich und Kontrastprüfung bestanden. Die Komponententests prüfen Statusansage als Live-Region, Rolle, Namen und Sperrzustand. Die Erreichbarkeit ist unten belegt. Die TalkBack-Prüfung mit der installierten App ist unten dokumentiert. |

## Windows-Emulator mit Metro in WSL

Unter WSL statt `npm run mobile` den Befehl `npm run mobile:wsl` verwenden.
Er startet Metro auf 28082 und die lokale [Windows-Brücke](../scripts/windows-bridge.mjs)
auf 38082. Beide Ports müssen frei sein. Voraussetzung ist `node.exe` aus
der WSL-Anleitung in der [README](../README.md). In Windows mit
`curl.exe http://127.0.0.1:38082/status` die Antwort `packager-status:running`
prüfen. Die Weiterleitung dient ausschließlich dem Entwicklungsserver.

Im Windows-Terminal `adb reverse tcp:8081 tcp:38082` ausführen und die APK
wie oben installieren. Den Debug-Server der App auf `127.0.0.1:8081`
setzen. Wenn die App beim Start kein Skript laden kann, die Meldung schließen,
mit `adb shell input keyevent 82` das Entwicklermenü öffnen, die Adresse in den
Entwicklereinstellungen unter „Debug server host & port for device“ eintragen
und neu laden. Die voreingestellte Emulator-Adresse kann bei lokal gebundenem
Metro zu HTTP 403 führen. Im Test wurde die Adresse in der leeren Debug-App
direkt als Einstellung `debug_http_host` gesetzt.

## Installationsnachweis M1.1–4 und Sichtprüfung M2.4

Unter Linux bestanden `npm ci`, `npm ls --all`, `npm run mobile` und
`npm run verify` im frischen Checkout von `badc305`. Der Admin-Build und
das Android-Bundle lagen getrennt vor. Nach dem Expo-Prebuild im generierten
Verzeichnis `apps/mobile/android` baute
`./gradlew --no-daemon --max-workers=6 -PreactNativeArchitectures=x86_64 assembleDebug`
mit der oben genannten Toolchain die Debug-APK für x86_64.
ZIP-Prüfung, `apksigner verify --verbose`, Paketname
`de.smartpantry.mobile` und Installation mit ADB waren erfolgreich.
SHA-256 der geprüften APK
`9b629ce314fe043dba1462ccc1e2400e51edc433ee204251efbc13562bf7038e`.

Die installierte APK lädt den aktuellen TSX-Einstieg über Metro. Nach dem
ersten Lauf wurde der Kontrast der Systemleiste im hellen Design korrigiert.
In `36b913f` wurden über `npm run mobile:wsl` beide
Systemdesigns auf Android 13 mit 640 × 1120 Pixeln, 320 dpi und Schriftfaktor
1,5 geprüft. Nach jedem Kaltstart erschien der simulierte Fehler. Ein Tippen
auf „Erneut prüfen“ führte über den Wartezustand zum Erfolg. Der
UI-Automator fand die bedienbare Schaltfläche und beide Ergebnistexte.
Die drei Aufnahmen zeigen den Wiederholungstest in beiden Designs.

| Fehler · hell | Prüfung · hell | Erfolg · dunkel |
|---|---|---|
| ![Fehler](android/fehler.png) | ![Prüfung](android/pruefung.png) | ![Erfolg](android/erfolg.png) |

## TalkBack-Prüfung M2.4

Für den Nachtrag vom 27.12.2026 lief auf demselben Android-Geräteprofil
[TalkBack 16.2](https://github.com/google/talkback/tree/229212fdf5842191d0a93fc95d9ca1423b346866)
als lokaler x86_64-Debug-Build mit englischer Systemsprache. Die App
verwendete den nativen Transport und das aktuelle Metro-Bundle.

1. Im dunklen Design eine Wiederholung mit einer um 4,2 Sekunden verzögerten
   UP-Antwort auslösen. Währenddessen die Schaltfläche mit TalkBack erkunden.
   Die Sprachausgabe enthält „Prüfe Verbindung …“, „Erneut prüfen, Button,
   disabled“ und anschließend „Server bereit“.
2. Dieselbe Schaltfläche erneut fokussieren. Die Ausgabe lautet jetzt
   „Erneut prüfen, Button“. Nach Entfernen der Backend-Weiterleitung und
   Wiederholung folgt „Server nicht verfügbar“.
3. Ins helle Design wechseln. Die Aktion bleibt mit „Erneut prüfen, Button“
   und dem Hinweis „Double-tap to activate“ erreichbar.

Alle drei Schritte bestanden. Ausgewertet wurden die von TalkBack an die
Sprachsynthese übergebenen Texte im Diagnoseprotokoll. Die Aussprache
wurde im Emulator ohne Audioausgabe nicht beurteilt.

## Prüfung der nativen Verbindung aus #46

Mit `npm run test:android` die [Adapterfälle](../apps/mobile/src/backend.test.tsx) und [Komponentenfälle](../apps/mobile/src/Connection.test.tsx) gemeinsam ausführen. Die zehn Fälle bestanden unter Jest mit React Native Testing Library. Die Tests für M3.1 prüfen den vollständigen Zielpfad über HTTP auf Loopback und über HTTPS sowie den sichtbaren Konfigurationsfehler ohne Netzwerkzugriff. Für M3.2 setzt der gemeinsame Client einen `AbortController` und einen Fünf-Sekunden-Timer ein. Er benötigt kein `AbortSignal.timeout`. Die Gegenprobe lässt den Transport trotz Abbruch weiterlaufen. Auch nach einer HTML-Antwort darf ein früherer, verspäteter Erfolg den Fehler nicht überschreiben.

Für M3.3–5 und QA-31-3 im Emulator in Chrome `http://127.0.0.1:28080/api/health` öffnen und mit der installierten App vergleichen. Auf dem Entwicklungsrechner die Administration starten und unter WSL mit `npm run bridge:check` prüfen. Bei laufendem Spring Boot müssen beide Anwendungen „Server bereit“ anzeigen. Spring Boot im eigenen Testaufbau stoppen, in beiden Oberflächen wiederholen und „Server nicht verfügbar“ prüfen. Spring Boot starten, die Health-Antwort abwarten und nach erneuter Wiederholung in beiden Anwendungen „Server bereit“ prüfen. Als Gegenprobe nur die Android-Adresse auf einen ungenutzten lokalen Port ändern. Dann darf allein Android scheitern.

## Gemeinsamer Ausfalltest

[QA-31-3](../e2e/admin.spec.mjs) nutzt eine installierte Debug-APK und
[ADB](../e2e/android.mjs) für die Android-Oberfläche. Playwright steuert
die Administration in Chromium. Die beiden Clients prüfen dieselbe
Spring-Boot-Instanz über getrennte Zugänge.

1. Einen eigenen Android-Emulator starten und die oben beschriebene APK
   installieren. Mit `adb devices` die Seriennummer ermitteln. Die App
   muss entsperrt und ohne Einrichtungsdialoge startbar sein.
2. Metro mit `EXPO_PUBLIC_API_URL=http://127.0.0.1:28080` und ohne Demo
   starten. Nur die Metro-Weiterleitung auf dem Gerät einrichten.
   Der Geräteport 28080 muss für den Test frei bleiben. Der Test verwendet
   `--no-rebind` und entfernt nur seine eigene Weiterleitung.
3. Im zweiten Terminal unter Linux oder WSL aus dem Projektstamm ausführen.
   Bei Windows-ADB in WSL zusätzlich `export ADB=adb.exe` setzen, falls
   `adb.exe` im Suchpfad ist. Alternativ den vollständigen WSL-Pfad als
   `ADB` setzen. Die Beispielnummer durch die des Testemulators ersetzen.

```bash
export ANDROID_SERIAL=emulator-5580
SMARTPANTRY_ANDROID_E2E=1 npm run test:e2e
```

Der Lauf startet [isolierte Dienste](../compose.e2e.yaml) auf Loopback.
Chromium verwendet Vite auf 25174. Android verbindet sich über ADB mit
dem Testbackend auf 28081, bei Windows-ADB über die temporäre
Windows-Brücke auf 38081. Der Test prüft die Anzeige beim Start,
stoppt ausschließlich das Testbackend und betätigt in beiden Anwendungen
„Erneut prüfen“. Nach dem Neustart wartet er auf UP und wiederholt den
Vorgang. Ein fehlender Emulator, der Demo-Modus oder eine nicht bedienbare
Schaltfläche lassen den angeforderten Gerätetest fehlschlagen.
Ohne `SMARTPANTRY_ANDROID_E2E=1` bleibt der Lauf auf Chromium beschränkt.

**Ergebnis zu #31** – Android 13 x86_64 mit der oben dokumentierten APK
und dem aktualisierten Metro-Bundle sowie Chromium unter Linux zeigten
„Server bereit“, „Server nicht verfügbar“ und „Server bereit“.
Als Gegenprobe wurde die Android-Weiterleitung entfernt. Nur Android
meldete einen Fehler, während `npm run bridge:check` für Administration
und Backend UP meldete. Nach Wiederherstellung der Weiterleitung auf 38080
war die Wiederholung erfolgreich. Der installierte Debug-Build mit Metro belegt
keinen Offline-Start aus #47.

## Chrome im Android-Emulator · #46

Am 27.12.2026 wurde `e143331` auf Android 13 x86_64 mit Chrome
103.0.5060.71 und der installierten Debug-APK mit Metro geprüft.

- **M3.3 bestanden.** Nach `adb reverse tcp:28080 tcp:38080` zeigte Chrome
  unter `http://127.0.0.1:28080/api/health` den Status `UP` und die native
  App „Server bereit“. Im isolierten Test mit Geräteport 28080 über
  Windows-Port 38081 antwortete Spring Boot mit `{"status":"UP"}`.
  Die App meldete auch dort „Server bereit“.
- **M3.4 bestanden.** `npm run bridge:check` erreichte Administration und
  Backend über 35173 und 38080. Alle vier Fälle von
  `node --test scripts/windows-bridge.test.mjs` bestanden. Metro meldete
  auf 28082 Betriebsbereitschaft und lieferte das Bundle über 38082.
- **M3.5 bestanden.** Für den Wiederanlauf lief der gebaute Admin-Client
  über Vite Preview mit `SMARTPANTRY_API_TARGET=http://127.0.0.1:28081`
  auf 25174. Eine temporäre Windows-Brücke leitete 35174 auf 25174,
  `adb reverse tcp:35173 tcp:35174` verband Chrome damit. Beide Clients
  meldeten zunächst „Server bereit“. Nach
  `docker compose -f compose.e2e.yaml stop backend` und „Erneut prüfen“
  zeigten beide „Server nicht verfügbar“. Nach
  `docker compose -f compose.e2e.yaml start backend`, UP und erneuter
  Wiederholung zeigten beide „Server bereit“.

Die Vite-Entwicklungsansicht über die reguläre Admin-Brücke blieb in
Chrome 103 auf Android leer. Die Ursache ist offen. Der Wiederanlauf
in diesem Browser wurde mit dem gebauten Webclient geprüft. Der Test
mit dem Entwicklungsserver und Desktop-Chromium ist oben dokumentiert.

## Eigenständige Android-Testinstallation ab Sprint 3

Die [Buildkonfiguration](../apps/mobile/app.config.js) setzt Versionsname und
Versionscode aus `SMARTPANTRY_BUILD`. Ohne Angabe ist der Wert 3. Der lokale
Testbuild nutzt die Testsignatur des generierten Android-Projekts. Für eine
Veröffentlichung ist er ungeeignet. Das Release-Bundle enthält die Wortmarke
SmartPantry und verwendet die lokale Systemschrift. OTA-Updates sind deaktiviert.

In einem eigenen Checkout mit der oben genannten Linux-Toolchain nach `npm ci`
die folgenden Schritte ausführen. Für einen isolierten ADB-Test gilt die
Loopback-Ausnahme nur bei gesetztem `EXPO_PUBLIC_LOCAL_TEST=1`. Für reguläre
Builds die Variable entfernen und einen HTTPS-Ursprung setzen. Im Test die
Demo-Variable entfernen. Für einen reinen x86_64-Emulatorlauf lassen sich
die Gradle-Arbeiter und die Zielarchitektur für dieses Terminal mit
`export GRADLE_OPTS="-Dorg.gradle.workers.max=4 -Dorg.gradle.project.reactNativeArchitectures=x86_64"`
eingrenzen. Für andere Geräte die Architektur passend wählen.

```bash
unset EXPO_PUBLIC_DEMO
export EXPO_PUBLIC_LOCAL_TEST=1 EXPO_PUBLIC_API_URL=http://127.0.0.1:28080
# Nur für die bisherigen automatisierten Diagnoseläufe zusätzlich EXPO_PUBLIC_DIAGNOSTICS=1 setzen.
SMARTPANTRY_BUILD=31 npm run apk:offline -w @smartpantry/mobile
apk=apps/mobile/android/app/build/outputs/apk/release/app-release.apk
adb install -r "$apk"
adb shell am start -n de.smartpantry.mobile/.MainActivity
adb shell dumpsys package de.smartpantry.mobile | grep version
```

Diese Befehle setzen ein gemeinsames Linux-Terminal für Build und ADB
voraus. Bei einem Windows-Emulator in WSL nach dem Build den Pfad mit
`wslpath -w "$PWD/$apk"` ausgeben. Die letzten drei Befehle in PowerShell
ausführen, dabei `"$apk"` durch den ausgegebenen Pfad in Anführungszeichen
und `grep version` durch `Select-String 'versionName|versionCode'` ersetzen.

1. **Umstieg und Erststart.** Die App separat installieren. Den ersten Start
   mit einer bereits installierten Chrome-PWA und mit einem frischen Profil
   prüfen. Die PWA behält ihren eigenen Speicher. Erst nach Prüfung der
   Android-App kann der Nutzer die alte PWA über Chrome manuell entfernen.
   Browserdaten und Service Worker anderer Anwendungen bleiben erhalten.
2. **Offline.** Metro beenden, Netzwerk und ADB-Weiterleitung zum Testbackend
   trennen. Mit `adb shell am force-stop de.smartpantry.mobile` vollständig
   schließen und erneut starten. Wortmarke, Text, „Server nicht verfügbar“
   und „Erneut prüfen“ müssen erscheinen. Netzwerk und Backend-Verbindung
   gemäß Tabelle wiederherstellen und einmal manuell wiederholen.
3. **Update.** Build 32 mit derselben Testsignatur neben dem laufenden Build
   vorbereiten. Während einer Anfrage in den Hintergrund und wieder zurück
   wechseln. Erst nach vollständigem Schließen mit `adb install -r` ersetzen.
   Beim Kaltstart die neue Version über `dumpsys package` kontrollieren.
4. **Fehler und Wiederherstellung.** Ein anders signiertes Paket mit höherer
   Nummer muss beim Update abgewiesen werden. Anschließend den Start der
   bisherigen Version prüfen. Zur Wiederherstellung den letzten funktionierenden
   Quellstand mit derselben App-ID und ursprünglicher Signatur unter einer
   höheren freien Nummer bauen und nach vollständigem Schließen installieren.
   Keine Deinstallation, kein Löschen von App-Daten.
5. **Sicherung.** Im zusammengeführten Manifest `fullBackupContent` und
   `dataExtractionRules` prüfen. Der Ausschluss für `file/SQLite/telemetry`
   umfasst Datenbank und Nebenfiles. Im isolierten Testprofil für Cloud-Backup
   und Gerätetransfer jeweils eine erlaubte Kontrolldatei und eine synthetische
   Ereignis-ID anlegen. Nur wenn die Kontrolldatei zurückkehrt und weder
   Ereignis noch Retry-Zustand auftauchen, gilt der jeweilige Versuch als belegt.

Die ausgeführten Prüfungen und verbleibenden Lücken stehen im
[Sprintbericht](sprint-3.md).
