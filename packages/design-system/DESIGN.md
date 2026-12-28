# Gemeinsames Design-System

Die Administration und die native Android-App verwenden das private npm-Paket `@smartpantry/design-system`. Beide Builds enthalten die benötigten Gestaltungsdaten. Sie bleiben bei einem Serverausfall verfügbar.

## Einbinden

Die [Administration](../../apps/admin/src/style.css) lädt das Webdesign über den Paketnamen.

```css
@import '@smartpantry/design-system';
```

[Der Web-Einstiegspunkt](index.css) lädt Inter Variable aus dem npm-Paket von Fontsource, die [Design-Tokens](tokens.css) und die [Komponentenstile](components.css). Das [Logo](assets/icon.svg) gehört zur Klasse `.sp-brand`.

Die [Android-Ansicht](../../apps/mobile/src/Connection.tsx) importiert `@smartpantry/design-system/native`. Die [nativen Tokens](native.json) bilden die verwendeten Farben und Abstände für beide Systemdesigns ab. Ein rem entspricht hier 16 dp. Die App verwendet die Systemschrift mit der Android-Schriftvergrößerung. Bei Änderungen an den gemeinsamen Werten beide Dateien anpassen. Der [Abgleich](contrast.test.mjs) prüft Farben und Abstände.

## Gestalten

- Die Administration lädt `tokens.css`. Bei `light-dark()` ist der erste Wert für helle und der zweite für dunkle Darstellung gedacht. Standard ist die Systemeinstellung. Für eine feste Variante am HTML-Wurzelelement `data-theme="light"` oder `data-theme="dark"` setzen. Android wählt anhand der Systemeinstellung die Werte aus `native.json`. CSS-Klassen und HTML-Attribute gelten nur im Web.
- `--sp-primary` dient grafischen Akzenten. Für Text auf Schaltflächen bilden `--sp-action` und `--sp-on-action` ein kontrastreiches Paar. Für den Hover-Zustand gilt `--sp-action-hover`.
- Pro Arbeitsschritt eine Hauptaktion mit `.sp-button` hervorheben. Für Nebenaktionen zusätzlich `.sp-button--secondary` verwenden. Eingabefelder mit `.sp-input` brauchen ein sichtbares Label.
- `.sp-card` gruppiert Inhalte. `.sp-kpi` hebt Kennzahlen hervor. Die Grundschrift verwendet gleich breite Ziffern. Geldbeträge in der Anwendung rechtsbündig setzen und nach deutscher Konvention formatieren.
- `.sp-badge` ist neutral. Die Zusatzklassen `.sp-badge--pending`, `.sp-badge--success` und `.sp-badge--error` unterscheiden Prüfbedarf, Erfolg und Fehler. Immer einen verständlichen Text ergänzen.
- Seitenaufbau, Navigation, Daten, Ereignisse und Formularlogik liegen in den Anwendungen. Beide Statusseiten zeigen Wortmarke, Karte, Status und Button. Eingaben und Kennzahlen sind für spätere Ansichten vorbereitet.

## Haushalt am PC und auf dem Smartphone

Die beiden freigegebenen Vorlagen stehen im Ideenwiki unter **Gui → GUI-Style → Style - Guide**. „Zur Gemeinschaftsliste“ ist die Hauptaktion. Die Ansicht zeigt den tatsächlichen Haushaltsnamen, die Rolle und die aktiven Mitglieder. Ein persönlicher Haushaltsname ist ein optionaler Alias des Haushalts.

| Bereich | PC | Smartphone |
| --- | --- | --- |
| Orientierung | Feste Seitennavigation, Pfad „Haushalt / …“, Rolle am Titel. | Zurück im Kopf, aktive untere Navigation, Hauptaktion über die volle Breite. |
| Anordnung | Mitglieder und offene Einladungen links, Namen und Verwaltung rechts. Bei knappem Platz folgen die Spalten aufeinander. | Eine scrollbare Spalte. Mitglieder, Einladungen, Namen, Verwaltung und Gefahrenzone folgen in dieser Reihenfolge. |
| Bedienung | Benannte Schaltflächen mit sichtbarem Tastaturfokus und mindestens 44 px Zielfläche. | Benannte Aktionen mit mindestens 48 dp Höhe und Breite. Text darf mit der Systemschrift wachsen. |
| Zustände | Initialen, Namen und Rollen kennzeichnen Mitglieder. Die leere Einladungskarte bietet einen direkten Einstieg. | Der Namenseditor öffnet sich in der zugehörigen Zeile. Die Einladungskarte bietet eine Aktion für den ersten Eintrag. |

Vor der Auflösung erscheinen die betroffenen Daten und die Bestätigung in einem eigenen Warnbereich. Die Darstellung verwendet in beiden Farbschemata Text und Farbe für diesen Bereich.

Die Aufnahmen zeigen denselben synthetischen Haushalt mit zwei Mitgliedern. [PC in Edge](../../docs/gui/haushalt-pc.png) · [Android 13 im Emulator](../../docs/gui/haushalt-android.png).

Am 28. Dezember 2026 wurden Namensbearbeitung und Einladung per Tastatur am PC geprüft. Bei 390, 900 und 1440 Pixeln meldete axe keine Verstöße. Der Chromium-Haushaltslauf prüfte Einladung, Einkauf und Austritt bis zur Auflösung. Auf Android wurde die Gemeinschaftsliste aus dem Haushalt geöffnet, per System-Zurück wieder verlassen und die Auflösung in der Vorschau abgebrochen.

## Prüfen

Die [Teststrategie](../../docs/android.md#teststrategie-für-die-migration) trennt Playwright und axe für die Administration von Jest und den Gerätetests für Android.

Im Projektstamm nach der Installation `npm test` und `npm run build` ausführen. Die Kontrasttests prüfen die im Test aufgeführten Hex-Farbpaare in beiden Modi auf mindestens 4,5 zu 1. Bei neuen Paaren den Test erweitern. Anschließend die Administration mit Tastatur und die Android-App mit TalkBack und großer Schrift prüfen. Jeweils ein schmales und ein breites Fenster in beiden Farbschemata verwenden. Für die Auslieferung nach gemeinsamen Änderungen beide Anwendungen neu bauen.
