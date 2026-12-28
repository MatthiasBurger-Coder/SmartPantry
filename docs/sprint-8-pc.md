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
mit 64 Tests und anschließend der beiden Läufe mit je 66 Tests auf
PostgreSQL 18 unter Compose und Testcontainers.

## Abnahme #87 am PC

| Kriterium | Geprüfter Ablauf und Ergebnis |
| --- | --- |
| A1 | Die Übersichtslinks und Kacheln öffnen die echten Haushalts- und Listenansichten. Der Admin gründet, ändert den gemeinsamen Namen, verwaltet Einladungen und löst den Haushalt nach Vorschau auf. Das Mitglied setzt seinen persönlichen Namen und kann austreten. Es erhält keine Einladungsverwaltung. Profil, Abmeldung und Rückkehr zur Übersicht sind weiterhin erreichbar. |
| A2 | Alex verschiebt seinen privaten Artikel mit Tab und Eingabetaste. Abbruch setzt den Fokus auf den auslösenden Knopf zurück. Lisa klappt die Glasposition per Tastatur auf, ändert ihren Anteil und sieht dabei Alex’ Menge und den getrennten Bedarf „Für alle“. Auch die Abbruchrückkehr der Mengenänderung ist geprüft. Die aktive Liste ist optisch hervorgehoben und über `aria-pressed` erkennbar. Beim Abschluss erhält die erste Auswahl den Fokus. Abbrechen bringt Alex zum Auslöser zurück, erneutes Öffnen und „Fertig“ bestätigen den eigenen Korb per Tastatur. |
| A3 | Die Übersicht kennzeichnet Kacheln und Vorschauen als Beispieldaten. Die echte Liste enthält ausschließlich die gespeicherten Artikel oder ihren eigenen Leerzustand. Ein MSW-Test beantwortet den ersten Listenabruf mit 503 und den zweiten mit einer leeren Liste. Nach Abmeldung in einem zweiten Chromium-Tab verschwindet der bereits angezeigte Hinweis im ersten Tab. Erneutes Laden führt zur Anmeldung. |

Die beiden bereinigten Bildschirmbilder stammen aus dem integrierten
Lauf mit Chromium, Vite, PostgreSQL 18.6 und Mailpit. Der Aufruf
`node scripts/check-community.mjs <Vite-Port> <Mailpit-Port> <Bildordner>`
erzeugt die Bilder der
[aufgeklappten Gemeinschaftsliste](../e2e/pc/iteration-8/gemeinschaftsliste.png)
und der [Abschlussprüfung mit Fokus](../e2e/pc/iteration-8/abschlusspruefung.png).
Der Lauf prüft die Einladungsansicht, Gemeinschaftsliste,
Abschlussprüfung und Glocke auch mit axe-core.

Mit dem MSW-Fall bestanden 52 von 52 Tests in `npm run test:web`.
Die Playwright-Suiten für Dashboard und Profil bestanden mit acht Fällen.
Die Fokusprüfung der Diagnoseansicht fiel bei paralleler Last zunächst
zweimal aus. Die Schaltfläche erhält den Fokus nun beim Layout unmittelbar
nach ihrer Freigabe zurück. Danach bestanden auch alle vier Fälle von
`npx playwright test ui.spec.mjs -g QA-34` im hellen und dunklen Design.

## Abnahme der Android-Glocke #86

Auf einem Android-13-Emulator (API 33, x86_64, 720 × 1280) lief die
lokal signierte Release-APK mit dem SHA-256-Wert
`97de27846572763b889e6bdd133a461d817a418ec672d18448d6fc5f5a1a0371`.
Das oben bezeichnete bootJar bediente beide synthetischen Konten.

1. QA Noah tritt aus dem Haushalt von QA Anna aus. Die native Glocke von
   QA Anna zeigt genau einen Hinweis zur Mengenprüfung. TalkBack 16.2
   kündigt die Glocke mit „Benachrichtigungen, Button“ und nach dem Öffnen
   die fokussierte Überschrift mit „Benachrichtigungen, Heading“ an.
   [Gerätebild mit TalkBack-Fokus](../e2e/android/iteration-8-hinweise.png).
2. Der Knopf „Gemeinschaftsliste ansehen“ öffnet den berechtigten
   Haushalt. Zurück führt zur Glocke. Per Tab ist der Zielknopf erreichbar.
   Das TalkBack-Diagnoseprotokoll nennt „Gemeinschaftsliste ansehen, Button“.
   Während der Hinweis offen bleibt, löst eine zweite Sitzung den Haushalt
   auf. Erneutes Aktivieren des alten Knopfs zeigt „Das Ziel ist nicht mehr
   verfügbar.“ Die App bleibt im Postfach.
3. Nach Abmeldung und Anmeldung als QA Noah zeigt die Glocke „Du hast
   keine Hinweise.“ Das frühere Ziel ist dort nicht erreichbar.

Für den Gerätefall wurde der Testdienst per `adb reverse` erreichbar
gemacht. ADB-Eingaben und die native Tastatursteuerung bedienten die
installierte App. Geprüft wurden der sichtbare Fokus und die von TalkBack
zur Sprachausgabe übergebenen Texte. Die Aussprache wurde nicht bewertet.
Der separate Jest-Fall `src/Notifications.test.tsx` und die
Android-Typprüfung bestanden ebenfalls.
