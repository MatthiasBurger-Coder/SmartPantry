# PC-Übersicht · Komponentenprüfung für #69

Ausgangspunkt ist `183056f2` mit „Mein Konto“ in `Account.jsx`. Maßgeblich sind
die Tabellen in [#67](https://github.com/MatthiasBurger-Coder/SmartPantry/issues/67)
und die Aktionen in [#69](https://github.com/MatthiasBurger-Coder/SmartPantry/issues/69).
Der Sichtvergleich verwendet die eingebettete PC-Minimalansicht der Notiz
„Startbildschirm“ (1344 × 756). Das separat bezeichnete Original mit 1347 × 756
lag für einen pixelgenauen Vergleich nicht vor.

## Einbindung durch #68

[DashboardDemo.jsx](../apps/admin/src/DashboardDemo.jsx) stellt den gemeinsamen
Kontext für die gesamte Übersicht bereit. `DemoNavigation` gehört oben in die
Seitenleiste, `DemoSettings` zwischen Profil und Abmeldung, `DemoTools` neben
die Begrüßung und `DemoContent` unter die Kopfzeile. Den Kontext nur in der
angemeldeten Übersicht einhängen und bei Sitzungsende entfernen. Bei direktem
Kontowechsel den React-Key wechseln. Der Anzeigename eignet sich dafür nicht,
da zwei Konten gleich heißen können. Keine Kontodaten an die Demo weitergeben.

Der [Testrahmen](../apps/admin/tests/dashboard.jsx) bildet die Platzverhältnisse
mit synthetischen Daten nach. Er gehört nicht zum Einstieg der Anwendung.
Die Prüfung der echten Anmeldung, des Profilwechsels und der Abmeldung bleibt
für #68 und #70 offen.

## Lokaler Nachweis am 28.12.2026

Geprüft wurde der Arbeitsstand zu #69 in einer separaten Ubuntu-WSL-Kopie
mit Node 24.19.0 und `npm ci`. Die vorhandenen WSL-Paketlinks ließen sich
unter Windows beim ersten Testlauf nicht auflösen.

| Kriterium | Prüffall und Ergebnis |
| --- | --- |
| HOME-02 | Vitest vergleicht alle Kachelwerte, Produkte und Belege mit #67. Chromium zeigt bei 1347 × 756 vier Kacheln in einer Zeile, gleich breite Vorschauen und beide Links vollständig. Die drei Elemente rechts im Kopf stehen in einer Reihe. axe meldet in der Übersicht keine Verstöße. |
| HOME-03 und HOME-03a | Alle elf Einstiege und acht Aktionen zeigen die erwartete Rückmeldung. Escape gibt den Fokus zurück, bei der Suche auch „Schließen“. Enter löst keinen Formularversand aus. „Übersicht“ schließt den Hinweis. Premium bleibt ohne Aktion. |
| HOME-04 und HOME-04a | Vier Checkboxen lassen sich einzeln setzen und zurücksetzen. Die Werte bleiben unverändert. Reload, Entfernen und erneutes Einhängen sowie ein Wechsel des React-Keys löschen die Auswahl. Keine Requests, Dateiauswahl oder Änderungen über die Web-Storage-Methoden im Klicktest. |

- `npm run test:web` bestand mit 32 Tests einschließlich [Komponententests](../apps/admin/src/DashboardDemo.spec.jsx).
- `npx playwright test dashboard-demo` bestand mit zwei [Chromium-Tests](../e2e/dashboard-demo.spec.mjs). Der erste erzeugt `dashboard.png` im Playwright-Ergebnisordner.
- `npm run test:architecture` und `npm run build -w @smartpantry/admin` bestanden. Der Produktionsbuild enthält bis zur Einbindung nur den bisherigen Kontobereich.
