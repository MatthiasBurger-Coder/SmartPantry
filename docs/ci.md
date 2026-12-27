# Qualitätsprüfung für Pull Requests, Nachtlauf und Releaseprobe

Der [Workflow](../.github/workflows/quality.yml) prüft einen Commit auf
getrennten Linux-Runnern. Der [Plan](../scripts/ci.mjs) nennt den Commit,
die Pflichtgruppen und die manuellen Nachweise. Der Push-Workflow bleibt
eigenständig. Für eine verpflichtende Merge-Prüfung muss das Repository
den Check **Gesamtprüfung** in den Branch-Regeln verlangen.

| Auslöser | Umfang |
| --- | --- |
| Pull Request | Änderungen seit der gemeinsamen Basis mit dem Zielbranch. Bei UI-Änderungen Fokus in beiden Designs, bei Änderungen am Designsystem für beide Clients. Bei Änderungen an Backend-Fachcode, API, Logging oder Statuslogik zusätzlich Mutation. |
| Nachtlauf um 01:17 UTC oder manuell ohne Eingabe | Alle Gruppen einschließlich Logging und Mutation am gewählten Stand. Der Zeitplan verwendet den Standardbranch. |
| Manuell mit `candidate` | Vollständigen 40-stelligen Git-Hash angeben. Alle Gruppen erneut starten und die Abnahme von Android und Chrome für genau diesen Commit verlangen. Die Prüfung veröffentlicht und deployt nichts. |

## Was läuft wo?

Bei manuellem Start lässt `probe=none` die Prüfung unverändert.
`screenshot` ohne Kandidat tauscht nur im Chromium-Runner ein Referenzbild
aus. `talkback` mit Kandidat blendet in der Auswertung den Nachweis für
das dunkle Design aus. Beide Gegenproben müssen rot enden. Danach einen
eigenständigen Lauf mit `none` für denselben Commit starten.

Die [Gruppen](../scripts/ci-suite.sh) benötigen jeweils einen frischen,
isolierten Runner. Für lokale Einzelprüfungen in Ubuntu Node 24.19,
npm 11, Python 3, Docker mit Compose und `npm ci` verwenden. Die
PostgreSQL-Gegenprobe benötigt Zugriff auf den lokalen Docker-Daemon.
Nur mit vertrauenswürdigem Code auf einem isolierten Testhost ausführen.

| Gruppe | Tests und Diagnose |
| --- | --- |
| fast | `npm run check -- --all` prüft Node, Architektur, Vitest samt MSW und Client-Vertrag, TypeScript, Jest sowie JUnit mit MockMvc, ArchUnit und API-Vertrag. Danach falschen App-Import in einer Kopie einschleusen und entfernen, beide Clients bauen. |
| postgres | `bash scripts/check-postgres.sh` vergleicht PostgreSQL 18 unter Compose und Testcontainers einschließlich Konkurrenz und Rollback. |
| mailpit | `npm run test:mail` sendet eine synthetische Nachricht und prüft das lokale Postfach. Der Runner entfernt sein eigenes Compose-Projekt danach. |
| chromium | Playwright prüft Ausfall und Wiederanlauf, globale Fehler, Bildvergleich, Tastatur und axe. Neue schwerwiegende und kritische Befunde sperren. |
| android | Lokale x86_64-Test-APK mit eingebettetem Bundle auf einem frischen API-33-Emulator installieren. Bei aktivem Logging zuerst die leere Datenbank prüfen. Danach den gemeinsamen Ausfall und den isolierten Verbindungsverlust prüfen. |
| mutation | `python3 scripts/calibrate.py --run` erzeugt die Abdeckungs- und Mutationsergebnisse mit V8, Jest, JaCoCo, PIT und Stryker. Fehlende Berichte sperren. Die Prozentwerte dienen der Kalibrierung. |

Änderungen an der Administration oder ihrem Logging-Adapter wählen den
Webpfad von `e2e/logging.spec.mjs`, Änderungen am mobilen Puffer den
Android-Pfad. Bei gemeinsamen Verträgen, Backend-Änderungen und im
Gesamtlauf prüfen beide Gruppen das Logging. Dann vergleicht der
Android-Lauf beide Clients mit derselben Spring-Boot-Instanz. Die BDD-Piloten
bleiben gemäß [Backend-Entscheidung](qa-backend.md) und
[Web-Entscheidung](sprint-2.md) bei JUnit und Playwright.

## Manuelle Belege und Wiederholung

Die Repository-Variable `QA_<vollständiger Commit-Hash>` enthält ein
JSON-Objekt. Für jeden im Plan genannten Namen einen Eintrag anlegen.
Beispiel mit fiktivem Commit und Platzhalter für den geprüften Bericht

```json
{
  "focus-admin-light": {
    "sha": "aaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaa",
    "status": "pass",
    "url": "https://github.com/example/project/issues/48#issuecomment-1"
  }
}
```

Die verantwortliche Person prüft die [Nachweise](../.github/ISSUE_TEMPLATE/nachweis.md)
vor dem Eintragen. Die Auswertung prüft Hash, Status und GitHub-Linkformat.
Inhalt und Erreichbarkeit des Berichts bleiben Teil der Sichtprüfung.
Nur bereinigte Verweise eintragen. Beide globalen Android-Fehler, SQLite-Update,
Backup und Gerätetransfer werden getrennt ausgewiesen. Für die Releaseprobe
kommen unter anderem Fokus und TalkBack je Design, Windows/WSL, Chrome,
Installation, Bilder, Offline-Start, Update und Wiederherstellung hinzu.

Im Bericht die betroffene Zeile und die Artefakte des Versuchs öffnen.
Die Aufbewahrung beträgt sieben Tage. Fehlende, übersprungene, blockierte,
fehlgeschlagene oder fremde Gruppen sperren. Nach Korrekturen **alle Jobs**
erneut starten. Ergebnisse unterschiedlicher Versuche werden nicht kombiniert.
Für die lokale Gegenprobe `node --test scripts/ci*.test.mjs` ausführen.
Die synthetischen Testbelege dienen nur der Prüfung der Auswertung.
