# Sprint 8 am PC

Der PC-Stand `ec3127e` ergänzt Haushaltsverwaltung, Einladungsbeitritt und
persönliche sowie gemeinsame Einkaufslisten. Der nächste Schnitt ergänzt
Einkäufe und die Vorschau zur Auflösung. Der folgende integrierte Lauf
verwendete Java 25, PostgreSQL 18.6, Mailpit, Vite, Chromium und zwei
synthetische Konten in getrennten Browserkontexten.

| Tickets | Beobachtung im Chromium-Lauf |
| --- | --- |
| #72, #76, #77 | Die Gründung ist nach verloren gegangener Antwort wiederholbar. Der Admin benennt den Haushalt um und korrigiert, kopiert und widerruft Einladungen. Lisa registriert sich über den Aufruf eines Links. Ein widerrufener Link, Ablehnen und ein verbrauchter Zweitlink gewähren keinen Beitritt. Nach der Annahme sieht Lisa ihre Rolle und kann einen persönlichen Haushaltsnamen festlegen. |
| #78 | Kaffee und seine Notiz bleiben anfangs privat. Aktives Verschieben zeigt den Kaffee gemeinsam. Die Notiz bleibt persönlich. Ein eigener direkt gemeinsam erfasster Artikel erscheint auch persönlich. „Für alle“ erscheint ausschließlich im Haushalt. Zurückholen erhält die private Notiz. |
| #80, #81 | Zwei einzelne Glasbedarfe haben verschiedene Empfänger. Lisa hakt ihr Brot ab. Alex wählt Lisas Glas, nimmt seinen Haken zurück und setzt ihn erneut. Lisas konkurrierende Zuordnung scheitert mit 409 und zeigt Alex als einkaufende Person. Abbruch der Auswahlprüfung hält den Korb offen. Nach Abschluss und wiederholtem Versand bleiben Alex’ Glas und Lisas Brotkorb bestehen. |
| #82, #83 | Entfernung kopiert Lisas offenen Bedarf privat. Wiedereintritt benötigt einen neuen Link. Der eigene Austritt ist bestätigt. Bei laufenden Haken meldet die Auflösung ihre Anzahl. Abbruch lässt den Haushalt bestehen. Nach Klärung wird die ausdrückliche Bestätigung angenommen. Eigene offene Bedarfe und die private Notiz bleiben erhalten, „Für alle“ entfällt. |

## Prüfbefehle und Ergebnis

- `npm run test:web` mit Node 24.19 in Linux. 47 Tests bestanden, darunter
  Auswahl einer Teilmenge, Konfliktbehandlung und Auflösungsvorschau.
- `npm run build -w @smartpantry/admin` erzeugte den Vite-Produktionsbuild.
- `npx playwright test dashboard-demo.spec.mjs profile.spec.mjs` gegen den
  isolierten Vite-Proxy. Acht Fälle bestanden, einschließlich Tastatur,
  Fokus, Sitzungsschutz und axe im hellen und dunklen Profil.
- `node scripts/check-community.mjs <Vite-Port> <Mailpit-Port>` lief bis zur
  Auflösung mit einem eigens gestarteten PostgreSQL-18-Backend. Der Lauf
  unterbrach die HTTP-Antworten erst nach erfolgreichem Commit und prüfte
  beim erneuten Senden dieselbe ID. Axe fand auf der Einladungsansicht,
  der Gemeinschaftsliste und der Abschlussprüfung keine Verstöße. SHA-256
  des geprüften bootJar:
  `18f36920e5a555d2039c711515cdcf21a031ff1d93d1c772ba1d36ab27db198d`.

Die Berechtigung für Änderungen an fremden Mengen und für das Abschließen
fremder Einkäufe ist weiterhin fachlich zu klären. Der PC-Lauf verwendet
getrennte Bedarfe mit gleichem Artikelnamen. Android-, TalkBack- und
Offline-Nachweise sind gesondert zu beurteilen.

## Nachtrag zu gemeinsamen Positionen und Hinweisen

| Ticket | Prüffall und Ergebnis |
| --- | --- |
| #78, #79 | Lisa fügt ihr Glas ausdrücklich zu Alex’ Position hinzu. Die aufgeklappte Zeile zeigt die beiden Empfänger, die Summe beträgt zwei Stück. Lisa erhöht ihren freien Anteil um eins und setzt ihn zurück. Die gemeinsame Bezeichnung „Glasware“ und die Rückbenennung erscheinen in der Summenzeile. Die Komponententests prüfen auch Abbrechen, separate Positionen beim Teilen und dieselbe Rückholabsicht nach Antwortverlust. |
| #84 A4 | Bestätigt der Server eine bereits im eigenen Korb markierte Menge, erscheint „Diese Menge ist bereits in deinem Korb.“ Der PC-Komponententest prüft den wiederholten Auftrag mit der aktuellen Version und den Fortbestand des fremden Korbs. |
| #86 | Nach Lisas Austritt erreicht Alex die Glocke mit der Tastatur. Die Überschrift erhält Fokus. Der Hinweis führt zur Gemeinschaftsliste. Lisa sieht ein leeres Postfach. Nach der Auflösung sieht Alex den Hinweis weiterhin ohne zugängliches Ziel. Axe fand im geöffneten Postfach keine Verstöße. Die Komponententests decken einen zwischenzeitlichen Haushaltswechsel und eine verspätete Antwort nach Verlassen des Postfachs ab. |

Der integrierte Chromium-Lauf verwendete zwei echte Browsersitzungen und
das PostgreSQL-18-Backend. Das geprüfte bootJar hatte den SHA-256-Wert
`e240947d2eebeab821f58e86cc68880b5103f3b7613bf6ab9d233ee08691cdbd`.
Die Web-Suite bestand mit 51 Tests, die gesonderte Playwright-Suite mit
acht Tests. Der Vite-Produktionsbuild war erfolgreich. Der
PostgreSQL-Test für #86 bestätigt, dass die Wiederholung des Austritts
keinen zweiten Hinweis erzeugt und nach Auflösung auch der API-Antwort
die Haushalts-ID fehlt. Dieser Fall war Teil des bestandenen Compose-Laufs
mit 64 Tests. Weitere Benachrichtigungsarten hängen von den offenen
Synchronisierungsregeln in #84 ab.
