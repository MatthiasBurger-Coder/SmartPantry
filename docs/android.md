# Android im ersten Sprint

Die [Expo-App](../apps/mobile/src/App.tsx) zeigt den kontrollierten Ablauf aus [#45](https://github.com/MatthiasBurger-Coder/SmartPantry/issues/45). Der erste Aufruf schlägt nach 750 ms fehl. Nach „Erneut prüfen“ folgt eine erfolgreiche Antwort. Der Hinweis „Demo“ bleibt sichtbar. Der [API-Client](../packages/api/index.js) wertet jede Antwort aus. Für den echten Transport in #46 lässt sich die übergebene Request-Funktion austauschen. Die bisherige Web-App hat keinen Anteil am Android-Start. Es findet keine Übernahme lokaler Browserdaten statt.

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

Ist Port 8081 auf dem Rechner belegt, beim zweiten Port in `adb reverse` den von Metro gemeldeten Port einsetzen, beispielsweise `adb reverse tcp:8081 tcp:8082`. Der Debug-Start benötigt Metro. Die Installation eines eigenständigen Offline-Builds, Update und Wiederherstellung sind Gegenstand von #47.

## Prüfstand zu #44 und #45

| Kriterium und Risiko | Prüfung und Befund |
| --- | --- |
| M1.1 und M1.3 · Start und Paket | `npm run mobile` meldete auf dem Ausweichport 8082 über `/status` den Wert `packager-status:running`. Der Android-Export und `expo prebuild --platform android --no-install` waren erfolgreich. Die APK-Erzeugung und Installation sind noch offen. |
| M1.2 · Typfehler im Einstieg | In einer isolierten Kopie `request={42}` einsetzen. `tsc --noEmit` scheitert mit TS2322 und Exit 2. Original besteht Typprüfung und Metro-Export. |
| M1.4 · Getrennte React-Versionen | Der Android-Export mit `npm run build -w @smartpantry/mobile -- --source-maps` enthielt nur die React-Instanz der App. Expo meldete kompatible Abhängigkeiten. `npm ls --all` endete mit Exit 0. |
| M2.1–3 · Bedienung und Fehlerzustände | Alle sechs [Komponentenfälle](../apps/mobile/src/Connection.test.tsx) bestanden. 503 trotz UP, DOWN, fehlender Status, ungültiges JSON, Netzfehler und Timeout führen zum Fehler. Eine verspätete Antwort ändert den Erfolg nach Wiederholung nicht. |
| M2.3 · Gegenprobe | Ohne `onPress` meldete Jest einen statt zwei Aufrufen und Exit 1. Mit Handler bestanden die Fälle erneut. |
| M2.4 · Lesbarkeit und Hilfstechniken | Tokenabgleich und Kontrastprüfung bestanden. Die Komponententests prüfen Statusansage als Live-Region, Rolle, Namen und Sperrzustand. Die Erreichbarkeit ist unten belegt. TalkBack war im Systemabbild nicht installiert. Die Sprachausgabe bleibt offen. |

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
Mit dem Commit dieses Nachtrags wurden über `npm run mobile:wsl` beide
Systemdesigns auf Android 13 mit 640 × 1120 Pixeln, 320 dpi und Schriftfaktor
1,5 geprüft. Nach jedem Kaltstart erschien der simulierte Fehler. Ein Tippen
auf „Erneut prüfen“ führte über den Wartezustand zum Erfolg. Der
UI-Automator fand die bedienbare Schaltfläche und beide Ergebnistexte.
Die drei Aufnahmen zeigen den Wiederholungstest in beiden Designs.

| Fehler · hell | Prüfung · hell | Erfolg · dunkel |
|---|---|---|
| ![Fehler](android/fehler.png) | ![Prüfung](android/pruefung.png) | ![Erfolg](android/erfolg.png) |
