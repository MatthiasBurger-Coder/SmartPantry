# Sprint 3 – Android offline starten und Verbindungsabbrüche abfangen

[Iteration 3](https://github.com/users/MatthiasBurger-Coder/projects/16/views/1?filterQuery=iteration%3A%22Iteration+3%22)
vom 22.01. bis 04.02.2027 gemäß [Planung #15](https://github.com/MatthiasBurger-Coder/SmartPantry/issues/15).
Der Implementierungsstand ist `3a1df1535601bde50d939a31511ebff0e4e6131f`.
Die Entwicklung begann vor dem geplanten Termin auf dem lokalen Branch
`sprint-3` ab `d73b0cc`. Der Ausgangsstand enthielt den Java-Port,
die getrennten Clients und den Versandkern. Die HTTP-Eingänge, die
Ereigniserfassung in beiden Oberflächen und die dauerhafte mobile
Warteschlange fehlten. Es gelten die Kriterien der acht verlinkten Tickets.
Die Prüfungen verwenden synthetische Daten.

## Entscheidungen und Grenzen

* [#5](https://github.com/MatthiasBurger-Coder/SmartPantry/issues/5) ·
  [Idempotency](../apps/backend/src/main/java/de/smartpantry/replay/Idempotency.java)
  trennt die Fachaktion vom Speicherport. Der PostgreSQL-Adapter belegt
  je Namensraum und Schlüssel eine transaktionsgebundene nicht wartende
  Sperre. Eine Hashkollision kann einen vorübergehenden Konflikt, aber
  keine fremde UUID liefern. Die Ergebnissuche prüft beide Spalten.
  Der HMAC bindet Version, Operation, API-Version, anonymen Kontext,
  UUID und sortierte JSON-Werte. Die E-Mail-Normalisierung folgt erst bei
  Neuanlage. Eine Stunde zwischen Bereinigungen beeinflusst die
  24-Stunden-Frist nicht. Die [HTTP-Dokumentation](../contracts/README.md)
  beschreibt Schlüsselwechsel und Fehlermeldungen.
* [#9](https://github.com/MatthiasBurger-Coder/SmartPantry/issues/9) ·
  Der [Eingang](../apps/backend/src/main/java/de/smartpantry/http/Telemetry.java)
  prüft vor dem Lesen das gemeinsame Budget beider Quellen. Bei belegten
  4096 IP-Plätzen warten unbekannte Absender bis zum Ablauf. Das Limit
  verwendet die Verbindungsadresse. Nach der Schema-Prüfung serialisiert
  die Instanz die Übergabe und merkt sich erfolgreiche IDs. Neustart,
  Verdrängung und andere Instanzen können erneute Ausgaben bewirken.
  204 bestätigt die Annahme. Der Export ist optional.
* [#11](https://github.com/MatthiasBurger-Coder/SmartPantry/issues/11) und
  [#12](https://github.com/MatthiasBurger-Coder/SmartPantry/issues/12) ·
  Nur die beiden LoggerProvider in [React](../apps/admin/src/LoggerProvider.jsx)
  und [Expo](../apps/mobile/src/LoggerProvider.tsx) verdrahten die Adapter.
  Der Telemetrieversand verwendet den unverpackten Transport. Der
  [SQLite-Adapter](../apps/mobile/src/SQLiteLogBuffer.ts) schreibt pro
  Transaktion eine versionierte FIFO von höchstens 500 Einträgen.
  Das begrenzt das Datenvolumen und vereinfacht atomare Änderungen.
  Auch einzelne Änderungen schreiben die gesamte FIFO. Bei einem Fehler
  bleibt der Puffer im RAM, nach 30 Sekunden versucht der nächste Zugriff
  erneut die Datenbank zu öffnen. Ein Prozessende kann RAM-Daten verlieren.
* [#13](https://github.com/MatthiasBurger-Coder/SmartPantry/issues/13) ·
  Der gemeinsame Kern exportiert Typen, Ports, Puffersteuerung, Bereinigung
  und Fehlererfassung. `@smartpantry/logging/http` stellt den Transport
  bereit, `@smartpantry/logging/admin` die Web-Factory. Im Backend bindet
  Spring den SLF4J-Adapter an AppLogger und ClientSink. Nur AppLogger
  ist in Anwendungsdiensten erlaubt. Die Validierung kennt keinen Logger.
* [#24](https://github.com/MatthiasBurger-Coder/SmartPantry/issues/24) ·
  MSW kontrolliert den HTTP-Verkehr der Administration. Android verwendet
  den nativen Basisadapter mit kontrolliertem Transport. Beide testen
  den echten Health-Client. Die gemeinsame Geräteabnahme bleibt in #48.
* [#47](https://github.com/MatthiasBurger-Coder/SmartPantry/issues/47) ·
  [Installation und Wiederherstellung](android.md#eigenständige-android-testinstallation-ab-sprint-3)
  verwenden lokal signierte Testpakete mit eingebettetem Bundle.
  Die bisherige Chrome-Installation und ihre Daten bleiben separat.
* [#42](https://github.com/MatthiasBurger-Coder/SmartPantry/issues/42) ·
  `python3 scripts/calibrate.py --run` startet die sechs Messläufe.
  Ohne `--run` zeigt das Skript die lokal gespeicherten Werte und
  kennzeichnet Abweichungen vom aktuellen SHA-256 der Quellpfade und
  Dateiinhalte. Markdown und Dokumentationsmaterial sind ausgenommen.
  Pro Suite werden nur neu erzeugte Berichte erfolgreicher Läufe übernommen.
  JaCoCo-Daten der getrennten Läufe werden getrennt ausgewiesen.
  Der PIT-Pilot beschränkt sich auf ausgewählte Bedingungen in der Validierung,
  Stryker auf Health und Status. Fehlende Mutationswerte sind keine Nullwerte.

## Prüffälle und Ergebnisse

Lokale Umgebung unter WSL mit Node 24.19, React, Expo, Spring Boot und Java
25 in Docker. Die HTTP-Tests verwenden MockMvc und für den Datenstrom
zusätzlich einen echten HTTP-Client gegen den zufälligen Port der Testanwendung.

| Kriterien | Risiko, Prüffall und Erwartung | Ergebnis |
| --- | --- | --- |
| IDEM-01, 07 | [HTTP-Test](../apps/backend/src/test/java/de/smartpantry/http/HttpTest.java) und [Client-Vertrag](../packages/api/contracts.spec.ts) prüfen fehlende, doppelte und ungültige Schlüssel, verschachtelte Duplikate, Übergröße und neue Absicht. | Ungültige Eingaben vor der Anlage abgewiesen. Dieselbe Absicht behielt den Schlüssel. |
| IDEM-02, 04, 08 | [PostgreSQL-Fälle](../apps/backend/src/test/java/de/smartpantry/registration/RegistrationPostgresCases.java) mit Antwortverlust, neuer Adapterinstanz, geänderter Geheimnisliste und nicht mehr verfügbaren Bedingungen. JSON-Typen und exakte Dezimalwerte vergleichen. | 201 nach 23:59:59 ohne erneuten Aufruf der Registrierung. Abweichende Werte lieferten 422. E-Mail und Passwort fehlten im Replay-Datensatz. |
| IDEM-03, 05, 06 | Nicht wartende Sperre bei konkurrierender Anfrage, anderer Kontext, Verbindungsabbruch und Bereinigung einer erneuerten Zeile. | 409 mit passendem Fehlercode. Nach dem Abbruch keine Teilanlage. Mit 24 Stunden griff wieder die E-Mail-Eindeutigkeit. Die erneuerte UUID blieb erhalten. Je 17 Fälle bestanden mit `npm run test:registration` und `npm run test:testcontainers` auf PostgreSQL 18. |
| LOG-9-1, 4 | [Streaming](../apps/backend/src/test/java/de/smartpantry/HealthTest.java) ohne Content-Length und MockMvc mit Kompression, ungültigem Folgeeintrag und gestörter Übergabe. | 65.536 Bytes ergaben 204, ein Byte mehr 413. Keine Teilverarbeitung bei ungültigem Stapel. Nach 503 wurde dieselbe ID angenommen. |
| LOG-9-2, 3, 5, 6 | 30 parallele Anfragen beider Quellen, fremder Forwarding-Header, zweite Adresse, Zeitgrenze, erneute MOBILE-ID und Cachegröße eins. | Eine Ausgabe je bekannter ID. Versuch 31 ergab 429 mit Retry-After. Nach 60 Sekunden war das Budget frei. Andere Instanz, Verdrängung und Ablauf erlaubten erneute Ausgabe. Der prozessübergreifende Gerätetest mit echtem Backend gehört zu #14. |
| QA-24-1–3 | [MSW](../apps/admin/src/Integration.spec.jsx) und [Android-Transport](../apps/mobile/src/backend.test.tsx) mit UP, 502, ungültigem Status und verspätetem Erfolg. Zusätzlich 503 mit UP, DOWN und HTML auf Android. | Nur die gültige Antwort zeigte „Server bereit“. Die manuelle Wiederholung erzeugte eine zusätzliche Anfrage. Das verspätete Ergebnis überschrieb die Anzeige nicht. |
| LOG-11-1–3 | Fehlergrenze, StrictMode, Ereignisidentität, Timeout und Ausschluss fremder Anfragen. [Chromium-Gegenprobe](../e2e/telemetry.spec.mjs) löst Fehler und abgelehntes Promise getrennt aus. | Der erste gebaute Client verschickte keine Ereignisse. Ein als Methode aufgerufenes Browser-fetch scheiterte. Nach der Korrektur zeigten der gebaute Client und Playwright je einen Code pro Fehler ohne Rohtext. |
| LOG-11-4 | Native Fehlergrenze in React Native Testing Library wiederholt einhängen, Fehler auslösen und Abonnements prüfen. | Ein Alert mit zugänglichem Text, ein UI_ERROR und Freigabe der Abonnements. Keine akustische TalkBack-Prüfung der Fehlergrenze. |
| LOG-11-5, 6 | In einer separaten Kopie den Inhalt unter dem echten LoggerProvider für Build 34 durch zwei Testknöpfe ersetzen. Jeweils in einem eigenen Kaltstart mit setTimeout eine Promise-Ablehnung oder einen unbehandelten JS-Fehler auslösen. SQLite vor und nach jedem Versuch und nach dem Neustart vergleichen. | Ein UNHANDLED_REJECTION und ein UI_ERROR, kein Rohtext. Die ungefangene Ausnahme beendete den Prozess. Nach dem Neustart waren beide IDs unverändert. Der reguläre Build 35 lieferte beide genau einmal an Spring Boot und leerte den Puffer. Ohne Nachweis beider Kategorien bleibt die Abnahme gesperrt. Die Auslöser sind nicht im Produkt. |
| LOG-12-1–3, 5 | [SQLite-Datei](../apps/mobile/src/SQLiteLogBuffer.test.tsx) über Node SQLite mit kontrollierter Uhr, Öffnungsfehler und neuer Verbindung. | Nach 501 Einträgen blieben die IDs 2–501. Verfall exakt nach 24 Stunden, Metadaten und begrenztes Zusammenführen nach Speicherfehler bestanden. Der Test ersetzt keine Android-Sicherungsprobe. |
| LOG-13-1–4 | ArchUnit mit injizierten Abhängigkeiten, [Importprüfung](../scripts/logging-rules.mjs) und Gegenproben mit zwei echten Re-Exporten in einer isolierten Kopie. | Der Import über `packages/api/index.js` und eine temporäre `fixture.js` zu expo-sqlite aus der Administration bzw. react-dom aus Android scheiterte mit der vollständigen Kette. Nach Entfernen bestanden die Prüfungen. `npm run check` führt die Regeln über die vorhandene Push-Auswahl aus. Auf GitHub ist kein Lauf für den lokalen Stand belegt. |
| LOG-12-4, 5 | Android 13 x86_64 ohne Metro. Drei Offline-Fehler, Verbindung zum isolierten Spring Boot über ADB wiederherstellen und SQLite vor und nach 204 auslesen. Danach Offline-Update mit gespeicherten Testfällen. | Drei IDs in derselben Reihenfolge am Backend, danach leere Warteschlange. Die Statusansicht blieb bis zur manuellen Wiederholung auf „Server nicht verfügbar“. Nach dem Update waren die vier gültigen Zeilen inklusive Metadaten unverändert. Inkompatible, abgelaufene und ausgeschöpfte Zeilen entfielen. Der neue Kaltstart erzeugte einen weiteren Fehler. |
| LOG-12-6 | In der APK mit aapt das Manifest und die referenzierten XML-Ressourcen prüfen. Lokal auf dem isolierten Testemulator `com.android.localtransport/.LocalTransport` mit `backup_local_transport_parameters` und jeweils `is_device_transfer=false` und `true` verwenden. | Alle drei XML-Ausschlüsse vorhanden. Ein erster Versuch mit gestoppter App meldete PACKAGE_STOPPED und wurde verworfen. In beiden Wiederholungen mit der App im Hintergrund gelangen `bmgr backupnow` und `bmgr restore 1 de.smartpantry.mobile`. Die jeweilige Kontrolldatei wurde wiederhergestellt, der Ordner mit events.db und einer zusätzlichen Probe fehlte. Kein echter Cloud-Dienst und kein physisches Zweitgerät. |
| M4.1–2 | Die PWA von `4d93de8` mit Angular bauen und über CDP in einem isolierten Desktop-Chromium-Profil installieren. Build 31 auf einem frischen Emulator separat installieren, ohne Metro und Netzwerk starten. | Keine Installierbarkeitsfehler. Der PWA-Status ließ sich nach der Installation auslesen. Die native Wortmarke, Meldung und Wiederholung erschienen. Nach Wiederverbindung und Tipp „Server bereit“. Android-Chrome verlangte beim Erststart eine Zustimmung. Die PWA-Probe fand daher in einem separaten Chromium-Profil statt. |
| M4.3–4 | Hintergrundwechsel, inkompatible Testsignatur, reguläres Update und Wiederherstellung mit höherer Versionsnummer. | Beim Zurückkehren blieb Version 0.1.31 aktiv. Die falsche Signatur ergab INSTALL_FAILED_UPDATE_INCOMPATIBLE. Build 31 startete erneut. Danach ließen sich 32 und der funktionierende Code mit Version 33 ohne Deinstallation starten. Signaturen der regulären Builds mit apksigner und Versionen mit dumpsys geprüft. |

Die regulären Testpakete für `de.smartpantry.mobile` hatten folgende SHA-256-Werte.
Die Testschlüssel und Binärdateien gehören nicht ins Repository.

| Build | SHA-256 |
| --- | --- |
| 31 | `012a842e7ce7aaac11472f3c48425ef949e887a11bde91bb5b2c03627f323051` |
| 32 | `8a365cb3c3713b95a99828a9e996425d03e521730368e30e6ac3f10889423563` |
| 33 | `0dadd2c020f697ceef4c22735031c93d0063439bdfeb8b15c16e02e4a749a154` |
| 35 | `7a12e44d631e434198d57b575610cc76a4cf622e80635b087b72e4d3a4e8b87e` |

Die Android-Prüfungen liefen auf der synthetischen Testinstallation mit JDK 21,
Gradle 9.4.1 und einem eingebetteten Hermes-Bundle. Gebaut wurde mit
`./gradlew --max-workers=4 -PreactNativeArchitectures=x86_64 assembleRelease`.
Für die zusätzlichen Testversionen wurden die Versionswerte im generierten
Projekt fortgeschrieben. Zwischen dem Geräteversuch und dem lokalen
Code-Commit wurde eine abschließende Leerzeile in `packages/logging/http.ts`
entfernt. Das Verhalten der geprüften Funktionen ist davon unabhängig.
Der Emulator wurde danach beendet.

## QA-42-1 und QA-42-2 · Messung

Quellstand 372007fe5f6a72186dea022313e192d9a31a8f6c620e2fc293afa67a9a2fa9da · Richtwerte ohne Sperre

| Bereich | Zeilen | Zweige | Mutation | Soll (%) | Sekunden |
|---|---|---|---|---|---|
| Web und Pakete | 214/216 (99.1%) | 167/174 (96.0%) | k. A. | 80/75/70 | 19.5 |
| Android | 115/133 (86.5%) | 86/117 (73.5%) | k. A. | 80/75/70 | 59.9 |
| Backend | 284/376 (75.5%) | 167/244 (68.4%) | k. A. | 80/75/70 | 29.5 |
| Backend · Registrierung | 25/49 (51.0%) | 2/20 (10.0%) | k. A. | 90/90/85 | – |
| Backend · Validierung | 37/37 (100.0%) | 67/68 (98.5%) | k. A. | 90/90/85 | – |
| Backend · Idempotenz | 64/120 (53.3%) | 40/84 (47.6%) | k. A. | 90/90/85 | – |
| PostgreSQL | 228/376 (60.6%) | 114/244 (46.7%) | k. A. | 80/75/70 | 23.1 |
| PostgreSQL · Registrierung | 48/49 (98.0%) | 18/20 (90.0%) | k. A. | 90/90/85 | – |
| PostgreSQL · Validierung | 34/37 (91.9%) | 42/68 (61.8%) | k. A. | 90/90/85 | – |
| PostgreSQL · Idempotenz | 104/120 (86.7%) | 52/84 (61.9%) | k. A. | 90/90/85 | – |
| PIT | k. A. | k. A. | 18/18 (100.0%) | 90/90/85 | 16.5 |
| Stryker | k. A. | k. A. | 13/13 (100.0%) | 80/75/70 | 39.4 |

PIT prüfte nur NEGATE_CONDITIONALS in RegistrationValidation ohne
canonicalEmail, phone, blank und Konstruktor. Stryker prüfte die
Health-Bedingung und die Statusfunktion. In beiden Piloten überlebte
kein Mutant. Ein falsch positiver Mutationsbefund wurde dabei nicht
beobachtet. Für den gesamten Registrierungs- und Idempotenzpfad fehlen
vergleichbare Mutationswerte. Die allgemeinen Richtwerte 80/75/70 und
90/90/85 für kritische Logik bleiben als Vorschlag bestehen. Insbesondere
die Zweige im Android- und Idempotenzpfad weiter untersuchen. Keine
numerische Sperre vor Freigabe und breiterer Messung.

Die [Gegenprobe](../scripts/calibration.test.mjs) schließt einen alten
Bericht aus und erhält einen unter dem Richtwert liegenden aktuellen Wert.
Auch bei der Korrektur der Android-Netzwerkkonfiguration wurden Messungen
des alten Stands verworfen. Die Tabelle stammt aus dem vollständigen
Wiederholungslauf. Die Zeiten schließen den Start der Werkzeuge ein.

## Abschlussprüfung

* `npm run check` bestand mit sieben Prüfgruppen. Die lokale Auswahl umfasst
  Node, Architektur, gemeinsame Pakete, Web, Android-TSX, Android-Jest und
  Backend. `node scripts/check-regressions.mjs` erkannte den fehlerhaften
  und den leeren Testlauf sowie den falschen TSX-Prop-Typ.
* `npm run verify` in einer separaten Linux-Kopie mit frischer Installation
  bestand mit 15 Node-, 12 Web-, 68 Paket- und 21 Android-Tests, Importprüfung,
  Vite-Build, Metro-Export sowie Gradle-Build. Der Backend-Lauf
  `npm run test:backend` meldete 80 JUnit-Fälle.
* `npm run test:e2e` bestand mit 14 Chromium-Fällen einschließlich echtem
  Backend, Wiederanlauf, Telemetrie, Bildvergleich, axe und Tastatur.
  Die beiden absichtlich ausgelösten Fehler im Telemetrietest sind erwartet.
* Alle acht Projektkarten stehen auf Done. Dies ist der lokale Arbeitsstand.
  Es erfolgte keine Veröffentlichung, Zusammenführung oder Releasefreigabe.
  Eine unabhängige Abnahme, der kombinierte Schlusslauf aus #48 und
  die übergreifende Logging-Abnahme aus #14 bleiben separat.
