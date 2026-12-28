# Iteration 8 · Serverstatus und gemeinsame Einkaufsliste

Ausgangspunkt ist der lokale Stand `13e28fc` mit der überarbeiteten Haushaltsansicht. Die Nachweise betreffen die Änderungen für [#94](https://github.com/MatthiasBurger-Coder/SmartPantry/issues/94) und [#95](https://github.com/MatthiasBurger-Coder/SmartPantry/issues/95) vom 28. Dezember 2026. Die Tests verwenden synthetische Konten.

## Rückweg vom Serverstatus

| Kriterium | Prüffall und Ergebnis |
| --- | --- |
| #94 AC1 | Der Komponententest scheiterte vor der Änderung am fehlenden Knopf. Jetzt ist „Zurück zur Anmeldung“ auch während der Prüfung bedienbar. Vitest und MSW prüfen Erfolg, Fehler, ungültige Antwort und Zeitüberschreitung. |
| #94 AC2 | Chromium öffnet nach Klick, Eingabe- oder Leertaste im selben Tab `/`. Parameter und Fragment entfallen. Genau ein Sitzungsabruf, keine Abmeldung, keine Anmeldung und keine weitere Statusanfrage. Der Lauf gegen Spring Boot bestätigt die Rückkehr zum Formular und die Fortsetzung einer aktiven Sitzung. |
| #94 AC3 | Die Wiederholung sperrt nur „Erneut prüfen“. MSW zählt genau einen weiteren Aufruf. Der Fokus bleibt auf dem inzwischen gewählten Rückweg. Die acht Linux-Referenzbilder für Hell und Dunkel wurden nach Sichtprüfung aktualisiert. |

## Gemeinsame Einkaufsliste

[PC hell](Einkaufsliste-light.png) · [PC dunkel](Einkaufsliste-dark.png) · [Android](Android.png)

| Kriterium | Prüffall und Ergebnis |
| --- | --- |
| #95 AC1 | Die PC-Referenz zeigt Marktoliven mit 2 Glas, Brot mit 2 Stück und Milch mit 1 Liter. Die Komponententests prüfen das Einklappen und erneute Öffnen sowie beide Einstiege in denselben Android-Dialog. |
| #95 AC2 | Unter „Für Lisa“ findet „ OLIV “ die vollständige Karte einschließlich Alex. „Für alle“ ergibt zunächst keinen Treffer und nach Löschen des Suchtexts nur Milch. Zwei Personen mit demselben Namen bleiben über ihre Mitgliedschaften getrennt. „Alle“ zählt auch ausgefilterte Karten. |
| #95 AC3 | Web und Android adressieren bei zwei Brotkarten nur die gewählte Anteils-ID. Die Auswahl lässt sich ohne Buchung abbrechen. Beim Zuordnen eines Glases für Lisa bleibt das Glas für Alex offen. Der Chromium-Lauf mit drei Sitzungen prüft auch die Rechte für fremde Mengen, Rücknahme, konkurrierende Körbe und Abschluss nach Antwortverlust. |
| #95 AC4 | Playwright und axe prüfen beide Farbschemata. Mit 150 % Schriftgröße erreicht Tab die letzte Aktion vollständig im sichtbaren Bereich. Beim Verlassen der Liste werden Suche und Filter verworfen. |

### Android und Abgleich

Der Lauf mit `node scripts/check-shopping-offline.mjs <Gerät A> <Gerät B> <API-Port> <Vite-Port> <Mailpit-Port> <Belegordner>` verwendete zwei Android-13-Emulatoren, Chromium, Mailpit und PostgreSQL 18. Die lokal gebaute x86_64-Release-APK lief als separates Testpaket `de.smartpantry.mobile.qa95`. Der Testtreiber kann diese Variante über `SMARTPANTRY_ANDROID_PACKAGE` auswählen. Die Versionsprüfung bezieht sich auf den lokalen Arbeitsstand mit der Testkonfiguration für Loopback.

- **Offline und Konflikt** — Der Haken für Lisa und eine Umbenennung blieben nach Flugmodus und Prozessstopp erhalten. Die Korrektur von 1 auf 0,5 und zurück auf 1 gelang. Beim Abgleich erschien der verworfene Name im Konflikthinweis.
- **Abschluss und Entzug** — Nach dem Abschluss von Brot am PC und einem Glas auf Android zeigten alle drei Clients noch ein Glas für Alex. Beide Archive enthielten je eine Zeile. Der Zugriff auf das jeweils fremde Archiv scheiterte. Beim Entzug der Mitgliedschaft mit wartender Änderung entfernte die App den lokalen Stand. Der nächste Offline-Start zeigte die Anmeldung. [Geräteansicht nach Entzug](Entzug.png)
- **TalkBack** — Auf dem Emulator mit 720 × 1280 Pixeln, elf Karten und 140 % Schriftgröße blieben die letzte Artikelaktion und [„Zur Übersicht“](TalkBack.png) vollständig erreichbar. TalkBack übergab „Entfernen · Zucchini, Button“, [„Zucchini für alle erhöhen, Button“](TalkBack-Menge.png) und „Zur Übersicht, Button“ an die Sprachsynthese. Geprüft wurden Fokusrahmen und übergebener Text. Die Audioausgabe wurde nicht bewertet.

### Daten und Auslieferung

Die im Auftrag freigegebene Ergänzung von `HouseholdItem.membershipId` löst die Mehrdeutigkeit gleicher Anzeigenamen. Personenbezogene Anteile verwenden die ID der Haushaltsmitgliedschaft analog zur Mitgliederliste. „Für alle“ liefert `null`. Endpunkte, Schreibrechte und Datenbankschema bleiben unverändert. Der Vertrag gilt auch in der Positionsliste und beim Abgleich. Zuerst das Backend aktualisieren. Ältere Antworten ohne ID erlauben keine zuverlässige Personenfilterung. Eine Rücknahme muss die Client- und Vertragsänderung berücksichtigen.

Die Karten berechnen offene Mengen in Tausendsteln aus dem Bedarf abzüglich aller reservierten Mengen. Das Häkchen zeigt eine Zuordnung zum eigenen Einkauf. Die Auswahl eines Filters erzeugt keine Zuordnung. Der Abschluss verwendet die vorhandene Prüfansicht.

### Ausgeführte Prüfungen

- Node 24, npm 11, Ubuntu unter WSL. `npm test`, `npm run coverage`, `npm run coverage:android`, `npm run typecheck:android` und `npm run build` einschließlich Abhängigkeitsprüfung, TSX und Metro. 28 Node-, 181 Vitest- und 81 Jest-Fälle bestanden. Web und Pakete erreichten 83,29 % Zeilen und 76,40 % Zweige, Android 88,50 % und 79,22 %.
- Für `packages/api/shoppingCards.js` erkannte Stryker 73 von 73 Mutationen. Dazu in einer isolierten Testkopie die beiden Node-Fälle mit Vitests `test` als `shoppingCards.spec.ts` ausführen, diese Datei in `vitest.mutation.mjs` auswählen und `npx stryker run --mutate packages/api/shoppingCards.js` starten. Die erste Runde zeigte Lücken bei den Filterbeschriftungen und den einzelnen Restmengen. Die zusätzlichen Assertions decken diese Fälle ab.
- Java 25 und PostgreSQL 18. `docker compose run --rm --no-deps backend-test ./gradlew --no-daemon checkPush` bestand mit 91 Fällen, `npm run test:testcontainers` mit 74. MockMvc und die Clienttests prüfen den OpenAPI-Vertrag für persönliche und gemeinsame Anteile.
- `npm run test:e2e` bestand mit 28 Chromium-Fällen. Die beiden neuen Fälle aus `e2e/shopping-cards.spec.mjs` bestanden separat. `node scripts/check-community.mjs <Vite-Port> <Mailpit-Port>` bestand mit isoliertem Spring Boot, PostgreSQL und Mailpit.

### Einordnung der neun manuellen PR-Prüfungen

Die Fokusfälle am PC wurden wegen des neuen Rückwegs mit Playwright in Hell und Dunkel erneut ausgeführt. Tab, Enter und Leertaste sowie die Fokusmarkierung nach der Antwort bestanden. Das neue Ziel bleibt bei einer verzögerten Antwort fokussiert. Die Geräteprüfung der Einkaufsansicht ergänzt die [Fokusprüfung des Serverstatus](../fokus/iteration-8/review.md).

Für die Android-Diagnose und die [fünf Android-Prüfungen zu Fehlern und Speicherung](../android-nachweise-iteration-8.md) gilt folgende Bewertung des Diffs zum bereits geprüften Stand der Iteration 8 (`1fb0745`).

| Prüfungen | Ergebnis für diesen Stand und Grenze der Übertragung |
| --- | --- |
| focus-admin-light, focus-admin-dark | PASS im neuen Lauf, siehe `e2e/ui.spec.mjs` und die Referenzbilder. |
| focus-android-light, focus-android-dark | PASS durch unveränderte Diagnoseansicht, Einstieg, native Farben und Statusprüfung. Der zusätzliche Export der Kartenfunktionen in der API führt beim Import keine Anfragen aus. Die früheren TalkBack-Läufe zur Wiederholung in beiden Designs bleiben für diesen Pfad anwendbar. |
| android-ui-error, android-unhandled-rejection | PASS durch unveränderte globale Fehlerbehandlung, Installation der Handler, Logger und Puffer. Die synthetischen Auslöser durchlaufen keine der geänderten Einkaufsansichten. |
| sqlite-upgrade | PASS durch unveränderte SQLite-Implementierung, Datenbankpfade und Aufbewahrungsregeln. Das ergänzte Mitgliedschaftsfeld gehört zur Einkaufsprojektion und ändert kein Telemetrieschema. |
| backup-exclusion, transfer-exclusion | PASS durch unveränderte Paketkonfiguration, Manifestregeln, Dateipfade, Sitzungsadapter und Abhängigkeitsversionen. Die ursprünglichen Sicherungs- und Transferversuche gelten für diese unveränderten Ausschlüsse. |

Die sieben übernommenen Android-Nachweise sind auf die genannten Pfade beschränkt. Der neue Test mit zwei Geräten prüft die geänderten Einkaufsansichten. Er wiederholt keine Backup- oder Fehler-Injektion.
