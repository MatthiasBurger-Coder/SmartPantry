# PC-Übersicht · Integration für #68 und Komponenten für #69

## Aktueller Stand

Die angemeldete [Übersicht](../apps/admin/src/Account.jsx) verwendet dieselben
[Daten und Kacheltexte](../packages/design-system/overview.ts) wie Android.
Eine Kachel zeigt die Gesamtzahl und bis zu vier Einträge mit Menge, Einheit
und Zuordnung zur privaten Liste oder Gemeinschaftsliste.
Kontohinweise, Haushalt und Darstellung folgen dem aktuellen Konto und System.
Ohne Bonerfassung bleiben Belege und Beträge ausgeblendet. Die bisherigen
Beispieldaten sind nur in der isolierten Komponentenvorschau sichtbar.

## Historischer Stand der Demo

Ausgangspunkt ist `183056f2` mit „Mein Konto“ in `Account.jsx`. Maßgeblich sind
die Tabellen in [#67](https://github.com/MatthiasBurger-Coder/SmartPantry/issues/67)
und die Aktionen in [#69](https://github.com/MatthiasBurger-Coder/SmartPantry/issues/69).
Der Sichtvergleich verwendet die eingebettete PC-Minimalansicht der Notiz
„Startbildschirm“ (1344 × 756). Das separat bezeichnete Original mit 1347 × 756
lag für einen pixelgenauen Vergleich nicht vor.

## Einbindung durch [#68](https://github.com/MatthiasBurger-Coder/SmartPantry/issues/68)

[Account.jsx](../apps/admin/src/Account.jsx) zeigt die Übersicht im Zustand
`account` und das Profil im Zustand `profile` neben derselben Seitenleiste.
Der aktive Menüpunkt ist markiert. Im Profil öffnet „Einstellungen“ einen
Hinweis und behält den Entwurf. „Übersicht“ verwirft ihn wie „Abbrechen“.
Während des Speicherns sind beide Rückwege gesperrt.
Beide Namensstellen und die Initialen verwenden den
bestätigten Anzeigenamen aus `createAccount`. Die Demo erhält keine Kontodaten.
Beim Wechsel zum Profil werden die Karten, die lokale Auswahl und die
Rückmeldungen entfernt. Bei Sitzungsprüfung oder Abmeldung verschwindet
auch die Seitenleiste. Das bestehende Profilformular
bleibt für alle Änderungen zuständig. Die Suche liegt außerhalb des Formulars.

Der separate Testrahmen aus #69 entfällt. Der [Browservergleich](../e2e/dashboard-demo.spec.mjs)
öffnet den PC-Client über `/` mit einer simulierten Sitzung. Die Kontoskripte
verwenden echte Dienste und synthetische Konten.

## Lokaler Integrationsnachweis für #68 am 28.12.2026

Arbeitsstand auf `ed9d6b7`, Ubuntu in WSL, Node 24.19.0, Chromium,
isolierte Compose-Dienste mit Spring Boot, PostgreSQL 18 und Mailpit.
Die beiden optionalen Argumente der Kontoskripte sind der Vite- und der Mailpit-Port.

| Kriterium | Prüffall und Ergebnis |
| --- | --- |
| HOME-01 | Anmeldung und Wiederherstellung zeigen den Namen in Begrüßung und Seitenleiste. Komponententests prüfen lange Namen mit und ohne simulierten Haushalt. Die Sitzungsantwort des echten Dienstes erfordert keinen Haushalt. |
| HOME-05 | `node scripts/check-profile.mjs 48173 48025` bestätigt Alex → Sam an beiden Stellen auch nach Neuladen. Abbruch von Pat erzeugt kein PATCH. |
| HOME-05a | Ungültiger Ländercode führt zu HTTP 400 und Fokus am Feld. Sam bleibt erhalten. Nach erfolgreicher Speicherung von Kim und Verlust der Antwort zeigt ein neuer GET den bestätigten Namen. Kein automatischer zweiter Schreibversuch. |
| HOME-06 und HOME-06a | `node scripts/check-account.mjs 48173 48025` prüft unterbrochene Abmeldung über Neuladen und Wiederverbindung hinweg. Der alte Cookie wird abgewiesen. Das Profilskript prüft Zurück und Direktaufruf nach Abmeldung in einem zweiten Tab. Vitest prüft verspätete GET- und PATCH-Antworten nach Kontowechsel sowie 401. |

Alle 26 Node-Tests (`npm run test:node`), 37 Webtests (`npm run test:web`),
die Architekturprüfung (`npm run test:architecture`) und der Produktionsbuild
(`npm run build -w @smartpantry/admin`) bestanden. Nach Beenden des lokalen
Vite-Servers für die Kontotests bestand `npx playwright test dashboard-demo profile.spec`
mit sieben Fällen. Darunter waren der Fokusweg zum Profil und axe in beiden
Designs, ein Sitzungsablauf mit offenem Demohinweis und ein verspäteter
Profilabruf nach Abmeldung.

Die separate Gesamtabnahme des Epics gehört zu #70. Ein realer Haushalt und
ein physisches Android-Gerät waren nicht Teil dieser PC-Prüfung.

## Früherer Komponentennachweis zu #69 am 28.12.2026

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
- `npm run test:architecture` und `npm run build -w @smartpantry/admin` bestanden. Der damalige Produktionsbuild enthielt noch den bisherigen Kontobereich.
