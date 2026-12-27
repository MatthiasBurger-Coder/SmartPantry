# Android und Administration im gemeinsamen Test

Grundlage für [#49](https://github.com/MatthiasBurger-Coder/SmartPantry/issues/49)
und [#48](https://github.com/MatthiasBurger-Coder/SmartPantry/issues/48)
am 27.12.2026 war ein frischer Checkout von `d3f05dc` ohne generierte Dateien.
Die [Anleitung](android.md) und die zusätzlichen Prüfskripte stammen aus
dem Arbeitsstand von Sprint 4. Die App und das Backend blieben unverändert.
Die Tests verwendeten den Statusdienst und synthetische Antworten.

## Einrichtung und Umstieg

* **M6.1** · Unter Ubuntu in WSL mit Node 24.19 und npm 11.17 liefen
  `npm ci`, `npm run backend`, `npm run admin` und `npm run mobile:wsl`.
  Metro meldete über `curl.exe http://127.0.0.1:38082/status`
  `packager-status:running`. Nach dem Start von Spring Boot meldete
  `npm run bridge:check` auf 35173 und 38080 jeweils OK. Windows-Chrome
  159.0.8154.113 zeigte auch nach Tab und Eingabetaste „Server bereit“.
  Erst der Build erzeugte `apps/admin/dist/index.html` und das Hermes-Bundle
  unter `apps/mobile/dist/_expo/static/js/android/`.
  Mit JDK 21, Android SDK 37, x86_64, `EXPO_PUBLIC_LOCAL_TEST=1` und
  `EXPO_PUBLIC_API_URL=http://127.0.0.1:28080` erzeugte
  `SMARTPANTRY_BUILD=41 npm run apk:offline -w @smartpantry/mobile`
  die Datei `apps/mobile/android/app/build/outputs/apk/release/app-release.apk`.
  `adb install` auf zwei frischen Android-13-Emulatoren war erfolgreich.
  Mit `adb reverse tcp:28080 tcp:38080` meldete die App „Server bereit“.
  SHA-256 der APK
  `8768fb8dc41a1534bb09d409bf9f3185b71ac53fcf611be25f96256384a6b3e9`.
* **M6.2** · Die Anleitung beschreibt die getrennte Installation, die
  verbleibenden Browserdaten, die optionale Entfernung der PWA und den
  Kaltstart mit neuer oder wiederhergestellter Version. Die alte PWA aus
  dem Testaufbau von Sprint 3 ließ sich mit `PWA.install` in einem separaten
  Chrome-Testprofil installieren. `Page.getInstallabilityErrors` blieb leer.
  Auch nach der APK-Installation lieferte `PWA.getOsAppState` den
  Installationsstatus. Erst danach wurde die Test-PWA separat entfernt.
  Wie im [Sprint-3-Test](sprint-3.md) handelte es sich um ein Desktop-Profil.
  Android-Chrome 103.0.5060.71 verlangte beim Erststart die Zustimmung zu
  den Nutzungsbedingungen. Ein Umstieg auf demselben Gerät ist daher offen.
* **M6.3** · Die [Design-Anleitung](../packages/design-system/DESIGN.md)
  unterscheidet CSS und native Tokens. Die [Teststrategie](android.md#teststrategie-für-die-migration)
  ordnet #20, #23–25 und #31–34 ausführbaren Befehlen und Plattformen zu.
  Die [Projektregeln](../AGENTS.md) trennen Zielwerkzeuge und vor Ort zu
  prüfende Skripte bereits.
* **M6.4** · Die Suche aus #49 mit `git grep -inE` ergab einen alten
  Cache-Ausschluss in `.gitignore` (für frühere Checkouts weiter sinnvoll),
  historische Angaben in Sprint 2 und 3, einen Parser im npm-Lockfile und
  die verbotene Browser-API samt Gegenprobe in den Logging-Regeln.
  Die Wörter „Entwicklungsworkflows“ und „Abdeckungswerten“ enthalten
  zufällig die gesuchte Buchstabenfolge. Keiner dieser Treffer startet
  einen mobilen Webclient. Relative Links und Abschnittsziele wurden
  lokal aufgelöst und `git diff --check` ausgeführt.

## Gemeinsame Prüfung

**M5.1** · `npm run verify` bestand zunächst mit 15 Node- und 21 nativen
Jest-Fällen. Nach Übernahme der neuen CI-Prüfungen und des zusätzlichen
SQLite-Tests bestanden im zweiten Lauf 25 Node-, 12 Web-, 68 Paket-
und 22 native Jest-Fälle. Die Importprüfung, der Admin-Build, die
TSX-Prüfung mit Metro-Export und der Gradle-Build mit JaCoCo bestanden.
`node scripts/check-app-import.mjs` erkannte den absichtlichen Import der
mobilen App aus dem API-Paket als `shared-to-app`. Nach Entfernen des
Imports bestand die Prüfung in derselben isolierten Kopie.
`npm run test:android` bestätigte die 22 Fälle auch separat.
`npm run typecheck:android` lief ohne Typfehler durch.

**M5.2** · Mit Windows-ADB in WSL, der eigenständigen APK 41 und dem
erweiterten [Smoke-Test](../e2e/admin.spec.mjs) bestand
`SMARTPANTRY_ANDROID_E2E=1 npm run test:smoke` (1/1). Chromium und der
Emulator erreichten Spring Boot auf Port 28081. Nach Stoppen des
Testbackends und Auslösen der Wiederholung zeigten beide „Server nicht
verfügbar“. Nach Neustart und erneuter Bedienung meldeten beide „Server
bereit“. Nur die ADB-Weiterleitung zu entfernen und die App neu zu starten
führte allein auf Android zum Fehler. Nach Wiederherstellung und Tipp
meldete auch Android erneut Erfolg. Der Test benutzte die reale Verbindung,
während #23 und #24 auf Komponentenebene kontrollierte Antworten verwenden.

**M5.3 · Web** · Die 14 Chromium-Tests einschließlich Bildvergleich,
axe und Tastatur bestanden. Von den acht Aufnahmen nach Tab und nach
Aktivierung stimmten sieben bytegenau mit den [geprüften Bildern](fokus/review.md)
überein. Vor der Leertaste im hellen Design wichen zwei Pixel am linken
Rand der Kontur ab. Die Sichtprüfung zeigte eine geschlossene grüne Kontur
mit weißem Zwischenraum. Die Referenzen blieben unverändert.

**M5.3 · Android** · Auf Android 13 x86_64 bei 640 × 1120 Pixeln, 320 dpi und
Schriftfaktor 1,5 blieben Wortmarke, Verbindungsstatus und Wiederholung
vollständig sichtbar. Der UI-Automator meldete in beiden Designs Erfolg
mit der Weiterleitung und Fehler ohne sie. Die beiden Aufnahmen dienen
der Sichtprüfung und ersetzen keine Referenzbilder.

| Ohne Server · hell | Mit Server · dunkel |
| --- | --- |
| ![Fehler und Wiederholung](android/sprint-4/sp4-light-error.png) | ![Server bereit](android/sprint-4/sp4-dark-success.png) |

**M5.3 · TalkBack und Fokus** · Auf dem zweiten Android-13-Testprofil
(Build 41, 720 × 1280, 320 dpi, Standardschrift, en-US) fehlte zunächst
TalkBack. [TalkBack 16.2](https://github.com/google/talkback/tree/229212fdf5842191d0a93fc95d9ca1423b346866)
wurde deshalb separat als x86_64-Debug-Paket mit JDK 17, Gradle 8.14.3
und NDK 27 gebaut. Der erste Build mit JDK 21 scheiterte am abweichenden
Kotlin-Ziel. Die App selbst blieb unverändert.

1. In Windows `node e2e/android/focus-server.mjs` starten. Mit
   `adb reverse tcp:28080 tcp:38104` den reservierten Emulator verbinden.
   Der [Testserver](../e2e/android/focus-server.mjs) antwortet abwechselnd
   mit HTTP 503 und nach 4,2 Sekunden mit HTTP 200.
2. Je Design die App kalt starten. Ab „Verbindung, Heading“ zweimal nach
   rechts wischen. Nach der Ansage der Schaltfläche doppelt tippen und die
   gesperrte Schaltfläche während der Anfrage erneut erkunden. Die Gesten
   liefen über die Touch-Ereignisse der Emulator-Konsole.
3. Beide Designs ergaben „Server nicht verfügbar“, „Erneut prüfen, Button“,
   „Double-tap to activate“, „Prüfe Verbindung …“, „Erneut prüfen, Button,
   disabled“ und „Server bereit“. Im ersten hellen Lauf unterbrach der
   Doppeltipp die Beschriftung. Die Wiederholung mit 4,5 Sekunden Pause
   bestätigte die vollständige Ansage. Pro Durchlauf genau zwei Anfragen.

Der grüne Rahmen blieb in allen sechs Aufnahmen vollständig sichtbar.
Der TalkBack-Hinweis überlagerte einen Teil der Wortmarke. Geprüft wurden
die an die Sprachsynthese übergebenen Texte und die Bilder. Die Aussprache
wurde nicht abgehört. Nach dem Test wurden die ursprüngliche Weiterleitung
und der vorherige Zustand der Bedienungshilfen wiederhergestellt.

| Design | Fehler | Während der Anfrage | Erfolg |
| --- | --- | --- | --- |
| Hell | [Fokus](android/sprint-4/talkback-light-before.png) | [Gesperrt](android/sprint-4/talkback-light-pending.png) | [Bereit](android/sprint-4/talkback-light-after.png) |
| Dunkel | [Fokus](android/sprint-4/talkback-dark-before.png) | [Gesperrt](android/sprint-4/talkback-dark-pending.png) | [Bereit](android/sprint-4/talkback-dark-after.png) |

**M5.4** · Beim Kaltstart mit `adb shell am start -S -n de.smartpantry.mobile/.MainActivity`
ohne WLAN, mobile Daten und ADB-Weiterleitungen erschienen „Server nicht
verfügbar“ und „Erneut prüfen“. Nach Wiederverbinden und einem Tipp folgte
„Server bereit“. Ein physisches Gerät wurde nicht eingesetzt.

Während einer kontrollierten Anfrage an einen lokalen Testserver wechselte
Build 41 in den Hintergrund und wieder zurück. Die Prozess-ID blieb gleich
und die laufende Prüfung meldete „Server bereit“. Erst nach
`adb shell am force-stop de.smartpantry.mobile` wurde das Update mit
`adb install -r` aufgespielt. Beim Kaltstart bestätigten
`adb shell dumpsys package de.smartpantry.mobile` und der UI-Automator
Version 0.1.42 und die bedienbare Statusansicht. Im zweiten Profil
verweigerte Android das mit einem anderen Testschlüssel signierte
Update auf 42 mit `INSTALL_FAILED_UPDATE_INCOMPATIBLE`. Die installierte
0.1.41 ließ sich danach wieder starten.

Zur Wiederherstellung wurde derselbe funktionsfähige Quellstand mit
`SMARTPANTRY_BUILD=43` gebaut und nach vollständigem Schließen über
Version 42 installiert. Version 0.1.43 zeigte beim Kaltstart ohne
Weiterleitung den erwarteten Fehler und die Wiederholungsaktion.
`apksigner verify --print-certs` bestätigte bei allen drei regulären
Testpaketen dasselbe Signaturzertifikat. Die Wiederherstellung benötigte
weder eine Deinstallation noch das Löschen der App-Daten.

| Testpaket | SHA-256 |
| --- | --- |
| 42 | `f381317577d6b9421a96791ee16631474fa8a3b141d499ee68c6851964471052` |
| 43 | `1092020af9cfe9b1cb14abd4f00466be01ba3988b145932f7a6bcdc0f6899d43` |
