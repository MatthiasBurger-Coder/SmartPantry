# Gemeinsames Design-System

React und Angular nutzen das private npm-Paket `@smartpantry/design-system`. Die gemeinsame CSS-Datei funktioniert in beiden Frameworks und wird beim Build mitgeliefert. Damit können beide Oberflächen auch bei einem Serverausfall ihren Status anzeigen. Spring Boot muss dafür keine Gestaltungsdaten liefern.

## Einbinden

Beide Anwendungen führen das Paket als Workspace-Abhängigkeit. In [React](../../apps/admin/src/style.css) und [Angular](../../apps/mobile/src/style.css) steht am Anfang der globalen CSS-Datei derselbe Import.

```css
@import '@smartpantry/design-system';
```

[Der Einstiegspunkt](index.css) lädt Inter Variable aus dem npm-Paket von Fontsource, die [Design-Tokens](tokens.css) und die [Komponentenstile](components.css). Das [Logo](assets/icon.svg) gehört zur Klasse `.sp-brand`. Das Installationssymbol und die Startfarben der PWA liegen separat in [public](../../apps/mobile/public) und [index.html](../../apps/mobile/src/index.html). Bei einer Änderung der Markenfarbe auch diese statischen Angaben abgleichen.

## Gestalten

- Die Werte in `tokens.css` gelten für beide Anwendungen. Bei `light-dark()` ist der erste Wert für helle und der zweite für dunkle Darstellung gedacht. Standard ist die Systemeinstellung. Für eine feste Variante am HTML-Wurzelelement `data-theme="light"` oder `data-theme="dark"` setzen.
- `--sp-primary` dient grafischen Akzenten. Für Text auf Schaltflächen bilden `--sp-action` und `--sp-on-action` ein kontrastreiches Paar. Für den Hover-Zustand gilt `--sp-action-hover`.
- Pro Arbeitsschritt eine Hauptaktion mit `.sp-button` hervorheben. Für Nebenaktionen zusätzlich `.sp-button--secondary` verwenden. Eingabefelder mit `.sp-input` brauchen ein sichtbares Label.
- `.sp-card` gruppiert Inhalte. `.sp-kpi` hebt Kennzahlen hervor. Die Grundschrift verwendet gleich breite Ziffern. Geldbeträge in der Anwendung rechtsbündig setzen und nach deutscher Konvention formatieren.
- `.sp-badge` ist neutral. Die Zusatzklassen `.sp-badge--pending`, `.sp-badge--success` und `.sp-badge--error` unterscheiden Prüfbedarf, Erfolg und Fehler. Immer einen verständlichen Text ergänzen.
- Seitenaufbau, Navigation, Daten, Ereignisse und Formularlogik liegen in den Anwendungen. Die Statusseiten verwenden bereits Logo, Karte, Status und Button. Eingaben und Kennzahlen sind für spätere Ansichten vorbereitet.

## Prüfen

Im Projektstamm nach der Installation `npm test` und `npm run build` ausführen. Die Kontrasttests prüfen die im Test aufgeführten Hex-Farbpaare in beiden Modi auf mindestens 4,5 zu 1. Bei neuen Paaren den Test erweitern. Anschließend beide Seiten bei schmalem und breitem Fenster, mit Tastatur und in beiden Farbschemata prüfen. Für die Auslieferung nach gemeinsamen Änderungen beide Anwendungen neu bauen.
