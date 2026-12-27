# Sprint 4 – Android und Chrome gemeinsam abnehmen und die Releaseprüfung erproben

**05.02.2027 bis 18.02.2027** · [Iteration 4 im SmartPantry-Board](https://github.com/users/MatthiasBurger-Coder/projects/16/views/1?filterQuery=iteration%3A%22Iteration+4%22) · Sechs offene Tickets. Alle acht Karten aus Sprint 3 stehen auf Done. Planungsbasis ist `345ca6a` auf `sprint-3`.

**Sprintziel** · Die installierte Android-App und die Chrome-Administration zeigen am selben Stand nach einem Serverausfall und manueller Wiederholung wieder „Server bereit“. Bereinigte Fehler lassen sich bis Spring Boot verfolgen. Im Review sperrt ein fehlender Android-Nachweis die Releaseprüfung. Mit vollständigen, bestandenen Prüfungen meldet der Probelauf die Eignung des Kandidaten, ohne etwas zu veröffentlichen oder auszurollen.

| Reihenfolge | Ticket | Arbeit und erwarteter Nachweis |
| --- | --- | --- |
| 1 · Anleitung | [#49](https://github.com/MatthiasBurger-Coder/SmartPantry/issues/49) | Im frischen Checkout beide Clients über Windows/WSL starten. PWA-Umstieg, Offline-Start, Update und Wiederherstellung nachvollziehen. Anleitung vor dem Schlusslauf aus #48 fertigstellen. |
| 1 · PR parallel | [#39](https://github.com/MatthiasBurger-Coder/SmartPantry/issues/39) | Auf #38 aufbauen. Integration, Verträge, Chromium und native Prüfungen getrennt ausweisen. Fehlende oder veraltete Pflichtbelege und neue schwerwiegende axe-Befunde müssen den PR sperren. Betroffene Logging-Pfade aus #14 einbinden. |
| 2 · Abnahme | [#48](https://github.com/MatthiasBurger-Coder/SmartPantry/issues/48) | Den Emulatoraufbau früh für #14 bereitstellen. Auf beiden Plattformen Erfolg → Ausfall → manuelle Wiederholung → Erfolg zeigen. Installation, Bedienung, Bilder, TalkBack und Fokus am Kandidaten prüfen. |
| 2 · Logging | [#14](https://github.com/MatthiasBurger-Coder/SmartPantry/issues/14) | Pro Anfrage genau ein zusammengehöriges Paar aus Client- und Backend-Ereignis nachweisen. Synthetische sensible Marker ausschließen. Nach verlorenem 204 die Ereignis-ID erhalten und die Fachaktion nur einmal ausführen. |
| 3 · Gesamtlauf | [#40](https://github.com/MatthiasBurger-Coder/SmartPantry/issues/40) | Nach #39 die vollständige Suite einschließlich #14 nachts und manuell starten. Einen Pflichtlauf gezielt scheitern lassen. Das Gesamtergebnis muss rot bleiben und bereinigte Diagnosen enthalten. |
| 4 · Releaseprobe | [#41](https://github.com/MatthiasBurger-Coder/SmartPantry/issues/41) | #40 für einen festen Commit erneut ausführen. Ohne TalkBack-Beleg trotz grünem Weblauf sperren. Erst mit #48, vollständigem Logging und manuellem Fokus beider Clients den positiven Fall prüfen. |

**Review** · Nach #37 je Kriterium Risiko, Testebene, Commit, Umgebung, Befehl, Soll, Ist, Gegenprobe, bereinigte Belege und Restrisiken verlinken. Die Reihenfolge enthält keine Kapazitätszusage. Bei Engpässen die gemeinsame Abnahme priorisieren und fehlende Prüfungen offenlassen. Keine automatische Schließung der Epics oder Freigabe numerischer Grenzwerte.

## Einstieg und offene Nachweise

Die [Planung in #15](https://github.com/MatthiasBurger-Coder/SmartPantry/issues/15)
und die verlinkten Ticketfassungen bestimmen die Abnahme. Die Ergebnisse aus
[Sprint 3](sprint-3.md) zeigen die einzelnen Abläufe. Der gemeinsame Lauf
für Sprint 4 steht aus. Am Ausgangsstand gibt es für GitHub Actions nur den
[Push-Workflow](../.github/workflows/push.yml).

* **#49 v2 · M6.1–4 und #48 v2 · M5.1–4** — Zuerst die
  [Android-Anleitung](android.md) im frischen Checkout durchgehen.
  Entwicklungsserver, Bundle und installierte APK getrennt prüfen.
  Web-CSS und native Tokens abgleichen, alte PWA-Verweise nach M6.4 bewerten.
  Für den Schlusslauf `npm run verify`, `npm run test:android` und die
  Import-Gegenprobe aus M5.1 protokollieren. In Hell und Dunkel auf Android
  Schriftmaß und Emulator festhalten, in Chrome Tastatur und axe prüfen.
  #48 kann unabhängig vom Abschluss der Logging-Prüfung abgeschlossen werden.
* **#14 v4 · LOG-14-1–6** — Am isolierten Backend mit Testproxy je Client
  einen Fehler auslösen. Die Korrelations-ID stimmt innerhalb jedes Paars
  überein und unterscheidet sich zwischen Anfragen. Bei Timeout und 503
  die Wiederholungsgrenzen prüfen. Nach Offline-Neustart und zweimaligem
  Vordergrundwechsel nur den gültigen Eintrag übertragen, den abgelaufenen
  verwerfen und den gültigen erst nach 204 löschen. Puffer, SQLite samt
  Journalen, Verkehr, Ausgabe, Export und Testartefakte auf Marker prüfen.
  Beide globalen JS-Fehler, Update, Backup- und Transferausschlüsse sowie
  Architekturprüfungen für den Kandidaten belegen.
* **#39 v3 · QA-39-1–4** — Die [vorhandenen Skripte](../package.json)
  für Schnelltests, PostgreSQL 18, Mailpit und Smoke-Tests mit MockMvc
  und beiden Vertragsseiten abgleichen. UI-Änderungen verlangen manuelle
  Fokusbelege der betroffenen Ansichten, Fachänderungen gezielte Mutation.
  Gemäß [Backend-Pilot](qa-backend.md) und [Web-Pilot](sprint-2.md)
  bleiben JUnit und Playwright im Einsatz.
* **#40 v3 · QA-40-1–3 und #41 v3 · QA-41-1–4** — Für beide Auslöser
  die erwarteten und tatsächlichen Ergebnisse einschließlich E2E,
  Bildvergleich, Abdeckung, PIT, Stryker und Emulator vergleichen.
  Den Release-Probelauf an einen vollständigen Commit-Hash binden.
  Ein Beleg für einen anderen Commit muss die Prüfung sperren.

Alle Fälle sind geplant. Für den Review ausschließlich synthetische Daten
verwenden. Vor dem gemeinsamen Lauf die Verfügbarkeit von Windows/WSL,
Android-Emulator, Docker und geeigneten GitHub-Runnern prüfen.
