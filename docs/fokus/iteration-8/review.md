# Tastaturfokus und TalkBack für den Pull Request der Iteration 8

Am 28.12.2026 wurden die vier Fokusprüfungen mit dem Produktstand
`f9719ed97e2cc9da373ae9d71fcd9e8d2f3d1246` ausgeführt. Die Testdaten
enthielten weder ein Konto noch einen Haushalt. Der zusätzliche PC-Fall
verwendete eine simulierte Sitzung und leere Listen.

| Prüfgruppe | Eingabe und erwartetes Ziel | Beobachtung | Ergebnis |
|---|---|---|---|
| `focus-admin-light` | Einmal Tab zu „Erneut prüfen“, mit Enter bzw. Leertaste wiederholen. | In beiden Durchläufen blieb der durchgehende grüne Rahmen mit hellem Abstand nach „Server bereit“ auf dem Knopf. [Bild nach Enter](admin-light.png) | PASS |
| `focus-admin-dark` | Derselbe Tastaturweg im dunklen Design. | In beiden Durchläufen war der Rahmen hellgrün mit dunklem Abstand, die Aktion blieb fokussiert. [Bild nach Enter](admin-dark.png) | PASS |
| `focus-android-light` | Mit TalkBack die Schaltfläche vor, während und nach der Anfrage erkunden. | Fokusrahmen um „Erneut prüfen“. TalkBack bezeichnete sie während der Anfrage als gesperrt und bei Erfolg wieder als bedienbaren Knopf. [Fehler](android-light-vorher.png) · [Wartezeit](android-light-wartend.png) · [Erfolg](android-light.png) | PASS |
| `focus-android-dark` | Derselbe Ablauf nach Wechsel des Android-Systemdesigns und Kaltstart. | Der Rahmen blieb in allen drei Zuständen sichtbar. Rolle, Sperre und Rückkehr zur bedienbaren Schaltfläche wurden angesagt. [Fehler](android-dark-vorher.png) · [Wartezeit](android-dark-wartend.png) · [Erfolg](android-dark.png) | PASS |

## Wiederholung am PC

Unter Ubuntu/WSL mit Node 24.19.0, Playwright 1.66.1 und Chromium
161.0.8219.4 im Projektstamm ausführen:

```bash
npx playwright test e2e/ui.spec.mjs e2e/dashboard-demo.spec.mjs \
  --grep 'QA-34|HH-01/04' --reporter=line
```

Die vier [Diagnosefälle](../../../e2e/ui.spec.mjs) prüfen vor und nach der
Wiederholung DOM-Fokus, Sichtbarkeit und durchgezogene Kontur. Die erste
Health-Antwort ist HTTP 503, die zweite HTTP 200. Jeder Fall stellte genau
zwei Anfragen. Die beiden Bilder zeigen die aktuelle 1280 × 720 große
Chromium-Ansicht. Auch der [Tastaturweg der Iteration](../../../e2e/dashboard-demo.spec.mjs)
bestand: Von der Übersicht öffnet Enter den Haushalt oder die private
Liste. Der Fokus landet auf der jeweiligen Überschrift, im neuen Formular
auf Haushaltsname bzw. Artikelname. Alle fünf Browserfälle bestanden.

## Wiederholung auf Android

Der Emulator lief mit Android 13 (API 33, Google APIs x86_64, Build
10836537), 720 × 1280 Pixeln, 320 dpi und englischer Systemsprache. Die
Sprache der Oberfläche war Deutsch. TalkBack 16.2 lief als gebundener
Bedienungshilfedienst mit aktivierter Berührungserkundung.

1. Im mobilen Arbeitsbereich mit `EXPO_PUBLIC_LOCAL_TEST=1`,
   `EXPO_PUBLIC_API_URL=http://127.0.0.1:48380` und
   `EXPO_PUBLIC_WEB_URL=http://127.0.0.1:48373` ein Android-Bundle über
   `npx expo export --platform android` bauen. Für diesen Lauf wurde der
   Hermes-Export als `assets/index.android.bundle` in das native
   x86_64-Testpaket der Iteration eingesetzt. Die APK wurde mit `zipalign`
   ausgerichtet, lokal signiert, mit `apksigner verify` geprüft und mit
   `adb install --no-incremental -r` installiert.
2. `node e2e/android/focus-server.mjs` starten. Mit `adb -s <Gerät> reverse
   tcp:48380 tcp:38104` den [lokalen Testserver](../../../e2e/android/focus-server.mjs)
   mit der App verbinden. Er liefert erst HTTP 503, dann nach 4,2 Sekunden
   HTTP 200. Je Design zählte der Server genau zwei Anfragen.
3. Nach `adb -s <Gerät> shell cmd uimode night no` bzw. `yes` die App kalt
   starten und ab der Anmeldung „Verbindung prüfen“ öffnen. In der
   Geräteansicht Fehlertext und „Erneut prüfen“ mit TalkBack erkunden.
   Dazu sendete `adb -s <Gerät> emu event mouse X Y 0 1` ein Niederdrücken
   und `… X Y 0 0` nach etwa 450 ms ein Loslassen. Die Knopfmitte lag bei
   (360, 475). Die Wiederholung wurde mit `adb -s <Gerät> shell input tap
   360 475` ausgelöst. Während der Wartezeit und nach Abschluss Text und
   Knopf erneut erkunden. Die Bilder wurden über `adb exec-out screencap -p`
   aufgenommen.
4. Im lokalen TalkBack-Debugbuild den Diagnosewert `pref_log_level=2`
   aktivieren und im Geräteprotokoll des TalkBack-Prozesses die tatsächlich
   zur Sprachsynthese geschickten `SpeechControllerImpl: Speaking fragment`
   auswerten. Je Design wurden „Server nicht verfügbar“, „Erneut prüfen,
   Button“, „Prüfe Verbindung …“, „Erneut prüfen, Button, disabled“ und
   „Server bereit“ geprüft. Die Aussprache war kein Prüfkriterium.

| Buildidentität | SHA-256 |
|---|---|
| Nativer x86_64-APK-Unterbau vor dem Einsetzen des aktuellen Bundles | `6338fa948d6e2f8144062844f27dce913bdff44a09888fe723f720af2a3ed516` |
| Hermes-Bundle des geprüften Produktstands | `64b3dcb18c5ce753688200c57d70f148a6973d597fb074e3c049036a8709a2c3` |
| Signierte Test-APK, identisch mit der auf dem Emulator installierten `base.apk` | `fcfbb283e20f661dbda25b4b3536a9603f1ab2140306c4cfdae42a5cfe03e7a3` |
| Installierter TalkBack-Debugbuild | `a6566370501df9a4a1f44e435a3f1f30fc0689403f338a95a38976207f8cc4d3` |

## Bindung an den PR-Kandidaten

Bei der Übernahme in die [commitgebundene CI-Abnahme](../../ci.md) den
vollständigen PR-Hash verwenden. Für einen späteren reinen Belegcommit
die Eingaben gegen den oben genannten Produktstand vergleichen:

```bash
git diff --exit-code f9719ed97e2cc9da373ae9d71fcd9e8d2f3d1246 "$KANDIDAT" -- \
  apps packages package.json package-lock.json playwright.config.js \
  e2e/ui.spec.mjs e2e/dashboard-demo.spec.mjs e2e/android/focus-server.mjs
```

Der Vergleich war für `abd8285be31c00134489e73c2e63ccb7e0efd6f0` leer.
Bei Änderungen an einer getesteten Oberfläche, ihrem Paketstand oder dem
Prüfaufbau ist der betroffene Lauf am Kandidaten zu wiederholen.
