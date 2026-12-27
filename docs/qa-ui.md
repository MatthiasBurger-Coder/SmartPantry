# Statusansichten prüfen

Prüfstand vom 27.12.2026 für die UI aus `da72252`. Die Tests verwenden
synthetische Health-Antworten. [Der reale Ausfalltest](android.md) bleibt separat.

## Administration unter Linux

Nach `npm ci` und `npx playwright install chromium` im Projektstamm ausführen.

```bash
npx playwright test ui.spec.mjs accessibility.spec.mjs --repeat-each=2 --reporter=list,html
```

Der bereinigte Lauf mit Node 24.19 und Playwright 1.66.1 bestand 24 von 24
Fällen. [Playwright](../e2e/ui.spec.mjs) verwendet den mitgelieferten
Chromium Headless Shell 161.0.8219.4 (1260), DPR 1, Inter Variable aus dem
Designsystem, eine feste Uhr und reduzierte Bewegung. Auf HTTP 503 folgt UP.

| Kriterium | Risiko und Soll | Ergebnis |
| --- | --- | --- |
| QA-32-1 | Gleiche Ansicht liefert gleiche Pixel | Je acht Vergleiche für Hell und Dunkel, 1024 und 1440 × 900, Fehler und Erfolg in beiden Durchläufen bestanden. Bei der Sichtung waren Status, Überschrift und Schaltfläche vollständig sichtbar. |
| QA-32-2 | Unbeabsichtigte Abstände bleiben erkennbar | In einer isolierten Kopie erzeugte 48 px Innenabstand der Karte im hellen Fehlerfall bei 1024 px ein Differenzbild mit 10 217 abweichenden Pixeln. Alle acht Referenzen blieben laut SHA-256 unverändert. |
| QA-33-1–3 | Neue schwere Barrieren sperren, geringere bleiben sichtbar | Vier axe-JSON-Berichte je Lauf ohne Befunde. Leerer Schaltflächentext erzeugte isoliert zweimal `button-name` mit `critical`. [Prüffälle](../e2e/accessibility.spec.mjs) decken alle vier Stufen und den genauen Geltungsbereich einer Ausnahme ab. |
| QA-34-1 | Tab erreicht „Erneut prüfen“, Enter bzw. Leertaste starten genau eine weitere Anfrage | Vor der Korrektur ging der Fokus nach Enter verloren. Jetzt in beiden Designs bestanden. Isoliert mit `tabIndex = -1` scheitert der Einstieg. |
| QA-34-2 | Sichtbarer Fokus vor und nach der Aktion | Die Sichtung der Playwright-Bilder zeigte beide Male eine Kontur um das einzige Tabziel in beiden Designs. Eine menschliche Prüfung am jeweiligen PR- oder Release-Commit steht aus. |

Vor Änderungen an den [Referenzen](../e2e/ui.spec.mjs-snapshots) Istbild und
Differenzbild sichten und betroffene Ansicht, Grund, Revision und Entscheidung
im Bericht zu #37 festhalten. Nur danach gezielt mit `--update-snapshots=changed`
aktualisieren und beide Läufe wiederholen. Standardmäßig ist das Schreiben
ausgeschaltet. Für [axe-Ausnahmen](../e2e/accessibility.mjs) Regel, Ziel,
Schwere, Design, Zustand und Begründung prüfen. Derzeit gibt es keine Ausnahmen.
Für die Fokusabnahme beide Vorher- und Nachher-Bilder mit der geprüften SHA
und dem Urteil zu Reihenfolge und Sichtbarkeit verknüpfen. Fehlt ein Design
oder stimmt die SHA nicht überein, bleibt die Abnahme offen.

## Android 13 x86_64 im Emulator

**QA-32-3** · Auf dem [Debug-Aufbau mit Metro](android.md) im Demo-Modus
640 × 1120 px bei 320 dpi einstellen. Mit `adb shell settings put system font_scale 1.0`
und anschließend 1.5 prüfen. Jeweils mit `adb shell cmd uimode night no` und
`yes` kalt starten. Nach dem Fehler die aktivierte Schaltfläche per UI Automator
lokalisieren und betätigen. Beide Zustände mit `adb exec-out screencap -p`
aufnehmen. In allen vier Kombinationen wechselte der Fehler zum Erfolg.
Die Sichtung der [acht nativen Bilder](../e2e/android) zeigte auch bei
vergrößerter Schrift vollständige Texte und eine erreichbare Aktion.

**QA-33-4 und QA-34-3** · TalkBack 16.2 auf demselben kurzlebigen
Emulator mit englischer Systemsprache, Schriftfaktor 1.0 und ausgeschaltetem
Audio. Für diesen Lauf den Demo-Modus entfernen und über ADB einen lokalen
Testserver anbinden. Er lieferte pro Design zuerst HTTP 503 und nach der
Wiederholung eine um 3,8 Sekunden verzögerte UP-Antwort. Die Anzeige mit
TalkBack erkunden, während der Wartezeit von Status zur Schaltfläche wechseln.

- In beiden Designs enthielt die TalkBack-Diagnose für die Sprachsynthese
  „Verbindung, Heading“, „Server nicht verfügbar“, „Erneut prüfen, Button“,
  „Prüfe Verbindung …“, „Erneut prüfen, Button, disabled“ und „Server bereit“.
  Die Aussprache wurde nicht gehört. Die [native Gegenprobe ohne Namen](sprint-2.md#sichtbelege-zu-3234)
  schlug in React Native Testing Library wie erwartet fehl.
- Der Testserver zählte je Design zwei Aufrufe auf `/api/health`.
  Der grüne Fokusrahmen lag nach dem Erfolg auf der Schaltfläche.
  Der TalkBack-Hinweis verdeckte den oberen Teil der Ansicht.
  Die erfolgreiche Aktivierung erfolgte über `adb shell input tap`.
  Der simulierte TalkBack-Doppeltipp löste im Versuch keine Anfrage aus.
  Die vollständige Navigation mit TalkBack-Aktion bleibt offen. Beim
  nächsten Lauf die Reihenfolge bis zur Aktion, genau eine Wiederholung
  per Doppeltipp und den Fokus ohne zwischenzeitliche Erkundung prüfen.
