# Sprint 4 – Android und Chrome gemeinsam abnehmen und die Releaseprüfung erproben

**05.02.2027 bis 18.02.2027** · [Iteration 4 im SmartPantry-Board](https://github.com/users/MatthiasBurger-Coder/projects/16/views/1?filterQuery=iteration%3A%22Iteration+4%22) · Sechs Tickets. Planungsbasis ist `345ca6a` auf `sprint-3`.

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

## Arbeitsstand vom 27.12.2026

Ausgangspunkt ist `d3f05dc` auf `sprint-4`. Die Anwendung blieb
unverändert. Zu den lokalen Prüfungen kamen die Läufe auf GitHub hinzu.

* **#49 und #48** stehen nach dem [Test im frischen Checkout](abnahme-4.md)
  und der gemeinsamen Abnahme auf Done. Die PWA lief wie in Sprint 3 im
  separaten Desktop-Profil. TalkBack wurde auf dem Android-Emulator geprüft.
* **#14** steht nach der [Logging-Prüfung](logging-4.md) auf Done.
  Die beiden Clientpfade, Wiederholungen, globalen JS-Fehler und
  Speicherprüfungen sind separat belegt.
* **#39–41** verwenden denselben [Workflow und Prüfplan](ci.md).
  Die lokale Gegenprobe prüft die Auswertung mit synthetischen Ergebnissen.
  Nach zehn erfolgreichen Checks für `2c88820` wurde
  [PR #50](https://github.com/MatthiasBurger-Coder/SmartPantry/pull/50)
  als `7213c63` integriert. Beide Git-Bäume sind identisch.

### GitHub Actions

Im [ersten Versuch](https://github.com/MatthiasBurger-Coder/SmartPantry/actions/runs/52048849747)
fehlte auf Ubuntu 26.04 der Suchpfad für `sdkmanager`. Die Android-Gruppe
blieb vor der Installation gesperrt. Das [Einrichtungsskript](../scripts/ci-android-sdk.sh)
verwendet jetzt den SDK-Pfad des Runners. Der [Regressionstest](../scripts/ci.test.mjs)
mit und ohne lokale Command Line Tools bestand zusammen mit 25 weiteren
Node-Tests unter Linux. Auch die Architekturprüfung und actionlint bestanden.

Die [PR-Matrix](https://github.com/MatthiasBurger-Coder/SmartPantry/actions/runs/52049144318)
und die [Push-Prüfungen](https://github.com/MatthiasBurger-Coder/SmartPantry/actions/runs/52049137628)
bestanden. Das Android-Testpaket lief auf dem Emulator gegen Spring Boot.
Die [Bild-Gegenprobe](https://github.com/MatthiasBurger-Coder/SmartPantry/actions/runs/52050590352)
am Merge-Commit meldete die erwartete Abweichung im hellen Design bei
1024 Pixeln und bewahrte das Differenzbild sowie die axe-Berichte auf.
Zusätzlich fiel in der Abdeckungsmessung ein sporadischer Fehler im
[Fokustest](../apps/admin/src/Administration.spec.jsx) auf. Der Test
prüfte den Fokus nach der Textänderung, bevor React den Effekt ausgeführt
hatte. Jetzt schließt `act` die Anfrage samt Effekt ab. Ein zweiter Fall
prüft, dass ein zwischenzeitlich fokussierter Link den Fokus behält.
Lokal bestanden danach 13 Webtests und alle 81 Fälle mit V8-Abdeckung.

Beim Eintragen der manuellen Belege wird der jeweilige Kandidat mit
`d3f05dc` verglichen. App- und Backend-Quellen, Verträge, Abhängigkeiten
und Designsystem stimmen überein. Unter `apps` und `packages` änderten sich
nur `SQLiteLogBuffer.test.tsx`, `Administration.spec.jsx` und `DESIGN.md`. Die verlinkten
Sichtprüfungen und Geräteproben beziehen sich auf diesen unveränderten
Produktstand. Die automatischen Gruppen laufen für jeden Kandidaten neu.

### Prüfungen der CI-Gruppen

Unter Ubuntu in WSL mit Node 24.19 und Docker, JDK 25 im Backend-Container.
Für jede Gruppe `SUITE=<Gruppe> bash scripts/ci-suite.sh` mit eigener
`GITHUB_ENV`-Datei aufrufen. Chromium bestand zunächst mit
`LOGGING=false` und danach mit `LOGGING=true` einschließlich beider
Exportvarianten.

| Kriterium und Risiko | Fall und erwartetes Ergebnis | Beobachtung |
| --- | --- | --- |
| QA-39-1 · Integrationslücken | fast prüft beide Vertragsseiten, MockMvc, Apps und Architektur. mailpit prüft den Versand. | 25 Node-, 68 Paket-, 12 Web-, 22 Jest- und 80 JUnit-Fälle bestanden. Beide Builds, Import-Gegenprobe und Mailpit bestanden. Der lokale Mailpit-Lauf nutzte nur den internen Containerport. |
| QA-39-1 · falsche PostgreSQL-Ergebnisse | postgres verlangt echte Konkurrenz und Rollback in beiden Umgebungen. | Compose und Testcontainers bestanden mit je 17 Fällen. Fehlender Docker-Zugriff und entferntes Schema-Kommentarstatement lösten die erwarteten Fehler aus. |
| QA-39-2 · falscher Erfolg | [Pflichtfälle](../scripts/ci-playwright.test.mjs) und [Matrix](../scripts/ci.test.mjs) mit fehlenden, übersprungenen, veralteten und fehlgeschlagenen Ergebnissen prüfen. | Die Gegenproben sperrten. Ohne Beschriftung der Schaltfläche meldete axe in beiden Designs den kritischen Befund `button-name`. Nach Wiederherstellung bestanden beide Scans. Der reguläre Chromium-Lauf bestand mit 14 Fällen. |
| QA-39-3/4 · falsche Testauswahl | UI, API und Fachcode getrennt ändern, Android-Ergebnis durch Web-Beleg ersetzen. | Plan wählt Fokus, Logging und Mutation entsprechend der Änderung. Web-Beleg für Android abgewiesen. |
| QA-40-1 · abweichende Pläne | Zeitplan und manuellen Start mit gleichem Hash simulieren. Gruppe mutation mit echten Testwerkzeugen starten. | Pläne identisch. PIT 18/18 und Stryker 13/13 im Pilotumfang erkannt. Messwerte unter Richtwerten, etwa 73,5 % Android-Zweigabdeckung, sperrten nicht. Messung vor Ergänzung des RAM-Tests. |
| QA-40-2/3 · verlorene Diagnose | In einer Kopie die helle Fehlerreferenz bei 1024 Pixeln gegen die dunkle tauschen. Separat einen blockierten Emulator simulieren. | Playwright lieferte Exit 1 und ein Differenzbild. Nach Wiederherstellung bestanden die Tests. Die Auswertung wies den blockierten Emulator trotz grünem Weblauf zurück. Artefaktübertragung auf GitHub offen. |
| QA-41-1–4 · fremde oder fehlende Belege | Jeweils einen Beleg entfernen oder austauschen. Danach vollständige synthetische Ergebnisse auswerten. | Die Prüfung benannte unter anderem fehlenden TalkBack- und Fokusnachweis. Nur der vollständige Testdatensatz bestand. Keine Veröffentlichung. |

`node --test scripts/ci*.test.mjs` bestand unter Windows mit Node 24.22.1
und in WSL. Die gesamte Node- und Architekturprüfung bestand in WSL.
Im Windows-Arbeitsbaum fehlten der Aufruf `python3` und die Auflösung von
`native.json` in der Importprüfung. Der Workflow ist für Ubuntu vorgesehen.
`actionlint` 1.7.9 prüfte die Workflowdatei ohne Befund.
Beim ersten Parallelversuch wurde das laufende Shell-Skript in der
Testkopie ausgetauscht. Bash meldete daraufhin einen Lesefehler.
Die Wiederholungen von fast und postgres mit unveränderter Datei
endeten beide mit Exit 0.

## Ursprünglicher Prüfplan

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

Für den Review ausschließlich synthetische Daten
verwenden. Vor dem gemeinsamen Lauf die Verfügbarkeit von Windows/WSL,
Android-Emulator, Docker und geeigneten GitHub-Runnern prüfen.
