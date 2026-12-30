# SmartPantry

**Was kaufen wir regelmäßig, wo ist es gerade günstig und wie viel lohnt sich auf Vorrat?**

SmartPantry soll diese Fragen für einen gemeinsamen Haushalt beantworten. Die App verbindet eine Einkaufsliste auf zwei Handys mit bestätigten Kassenbons, dem aktuellen Vorrat und regionalen Wochenangeboten. Sie soll erklären, wann sich ein Vorratskauf lohnt, wann eine kleine Menge genügt und wann der Haushalt besser wartet.

**Projektstand** — Unter „Gemeinschaften“ können Admins persönliche Einladungen erstellen, ersetzen und widerrufen. Mitglieder können einen eigenen Namen für den Haushalt festlegen. Unter „Einkaufsliste“ teilen sie einzelne Bedarfe, während ihre Notizen privat bleiben. Wer einen Artikel „Für alle“ anlegt, weist ihn dem Haushalt zu. PC und Android zeigen in der Übersicht die aktuellen Kontodaten.

PC und Android unterstützen parallele Einkäufe und den Abschluss einzelner Mengen ohne Bon. Android öffnet die zuletzt geladene Haushaltsliste auch nach einem Neustart im Flugmodus, solange die lokal bestätigte Sitzung gültig ist. Mengen, Bezeichnungen und Haken lassen sich weiter bearbeiten. Nach der Wiederverbindung prüft die App die Mitgliedschaft und gleicht Änderungen automatisch ab. Bei widersprüchlichen Änderungen desselben Werts erscheint ein blauer Texthinweis. [Prüfnachweise zur Iteration 8](docs/sprint-8.md)

Alle aktiven Mitglieder dürfen „Für alle“ bearbeiten. Einen persönlichen Anteil können die zugeordnete Person und der Admin ändern. Beim freiwilligen Austritt und bei Entfernung erhält die Person ihre eigenen offenen, noch nicht abgehakten Mengen genau einmal privat. Der Admin kann die gemeinsamen Mengen prüfen. Vor der Haushaltsauflösung entscheidet er ausdrücklich über die offenen Einkäufe. [Anteilsrechte](docs/sprint-8-anteilsrechte.md) · [Austritt und Auflösung](docs/sprint-8-austritt-aufloesung.md)

In der gemeinsamen Einkaufsliste lassen sich Artikel suchen und nach Personen oder „Für alle“ filtern. Die Karten zeigen alle Anteile und die noch offenen Mengen. Mit einem Haken übernimmst du alle offenen Anteile der Karte. Auch bei aktivem Personenfilter zählt die angezeigte Gesamtmenge. Dein Einkauf beginnt automatisch. Im **Einkaufskorb** siehst du, wer welche Mengen hat. Dort kannst du eigene Artikel entfernen oder die Mengen je Person korrigieren. „Korb leeren“ gibt nach Bestätigung nur deine Mengen frei. Beim Abschluss prüfst du die gekauften Mengen und bestätigst mit „Fertig“.

Andere Geräte sehen Änderungen automatisch. Bei geänderter Aufteilung prüfe den aktuellen Stand und hake erneut ab. Am PC bleiben bei Netzverlust die angezeigte Liste und laufende Eingaben erhalten. Speichern ist erst nach dem Abgleich wieder möglich. Auf Android kannst du nach vollständigem Laden auch offline abhaken. Orange markierte Änderungen sind noch ausstehend. [Umsetzung und Prüfnachweise zu #103](docs/epic-008.md)

Früherer Stand der Einkaufsliste · [Prüfbericht und Bildschirmbilder](docs/iteration-8/README.md)

Über „Verbindung prüfen“ öffnest du den Serverstatus. „Zurück zur Anmeldung“ führt auch während der Prüfung zum Kontoeinstieg. Die Android-App hat zusätzlich einen Demo-Modus. Der separate React-Prototyp für den PC liegt außerhalb dieses Repositories. [Sprint 1](docs/sprint-1.md) · [Sprint 2 und Testnachweise](docs/sprint-2.md) · [Sprint 3](docs/sprint-3.md) · [Sprint 4 und Abnahme](docs/sprint-4.md) · [Sprint 5 und Prüfnachweise](docs/sprint-5.md) · [Sprint 6 und Profilprüfung](docs/sprint-6.md)

## Lokal entwickeln

Voraussetzungen sind Node.js 24.19 mit npm 11 und Docker mit Compose. Java 25 LTS und Gradle laufen im Container. Im Projektordner einmal `npm ci` ausführen und danach die gewünschten Dienste jeweils in einem eigenen Terminal starten.

| Befehl | Anwendung | Lokale Adresse |
| --- | --- | --- |
| `npm run backend` | [Spring Boot](apps/backend) mit PostgreSQL 18 und Mailpit | [Serverstatus](http://127.0.0.1:28080/api/health) · [Testpostfach](http://127.0.0.1:28025/) |
| `npm run admin` | [React-Administration](apps/admin) für den PC | [localhost:25173](http://localhost:25173) |
| `npm run mobile` | [Android-App mit Expo](docs/android.md) | Metro auf localhost, standardmäßig Port 8081. Für den Windows-Emulator aus WSL `npm run mobile:wsl` verwenden. |

Beim ersten Start lädt der Gradle Wrapper die Abhängigkeiten herunter. In der Administration nach dem Serverstart „Verbindung prüfen“ und dann „Erneut prüfen“ wählen. Vor dem Start von Metro die Adresse mit `export EXPO_PUBLIC_API_URL=http://127.0.0.1:28080` setzen und den Backend-Port über ADB weiterleiten. Für eine Vorführung ohne Backend `EXPO_PUBLIC_DEMO=1 npm run mobile` verwenden. [APK, Emulator und ADB einrichten](docs/android.md).

### Lokaler Kontotest

Für einen isolierten Test mit [Mailpit](http://127.0.0.1:28025/) in der lokalen `.env` die folgenden Werte setzen. Zwei **verschiedene** zufällige Geheimnisse mit je `openssl rand -hex 32` erzeugen und als `SMARTPANTRY_REPLAY_SECRETS` und `SMARTPANTRY_CODE_SECRET` ergänzen. Das zweite Geheimnis muss über Neustarts und auf allen Instanzen gleich bleiben. Ein Wechsel macht bereits erzeugte Bestätigungscodes unbrauchbar.

```dotenv
SMARTPANTRY_LOCAL_TEST=true
SMARTPANTRY_WEB_ORIGINS=http://127.0.0.1:25173,http://127.0.0.1:35173
SMARTPANTRY_TERMS_VERSION=demo
SMARTPANTRY_TERMS_TEXT=Testbedingungen für synthetische Daten. Nur für lokale Tests.
```

Backend und PC-Client neu starten. „Konto erstellen“ wählen, eine frische Adresse unter `example.invalid` angeben und die Testbedingungen lesen. Den achtstelligen Code aus Mailpit innerhalb von 15 Minuten bestätigen. Ein Ersatzcode ist nach 60 Sekunden möglich. Erst danach mit dem Passwort anmelden. Auf Android zuerst den [lokalen Build und die Portweiterleitung](docs/android.md) einrichten. Die Anmeldung gewährt keine Haushalts- oder Administrationsrechte.

Außerhalb isolierter Tests `SMARTPANTRY_LOCAL_TEST` weglassen, HTTPS und ausdrücklich zugelassene Web-Ursprünge verwenden. Die Testbedingungen sind kein freigegebener Rechtstext. Der Versand mit lokaler Absenderadresse ist für Mailpit vorgesehen.

### Live-Daten in der [Übersicht](docs/dashboard-demo.md)

Am PC und unter Android lädt die Übersicht beim Öffnen und danach alle zehn Sekunden die private Liste mit bis zu vier Artikeln, den Haushalt und die Zahl der Kontohinweise. In der gemeinsamen Kachel für Anzahl und Vorschau steht bei jedem Artikel „Private Liste“ oder „Gemeinschaftsliste“. Eigene geteilte Artikel zählen einmal. „Heute“ beginnt um Mitternacht in der Zeitzone Europe/Berlin. Bei einem Ladefehler lässt sich die Abfrage direkt wiederholen. Die Bonerfassung ist noch nicht verfügbar.

### Mein Profil

Nach der Anmeldung auf dem PC oder unter Android „Mein Profil“ wählen. Ein Haushalt ist dafür nicht erforderlich. Der Anzeigename ist Pflicht, die E-Mail-Adresse ist schreibgeschützt. Vorname, Nachname und Telefonnummer lassen sich einzeln leeren. Die Telefonnummer mit Pluszeichen und Ländervorwahl eingeben.

Die Anschrift ist freiwillig. Straße, Hausnummer, Postleitzahl, Ort und Ländercode zusammen eingeben. Der Adresszusatz ist optional. „Anschrift entfernen“ löscht die Anschrift erst beim Speichern. „Abbrechen“ verwirft den Entwurf. Auf dem zweiten Gerät das Profil erneut öffnen, um die gespeicherten Angaben abzurufen. Bei einer unterbrochenen Übertragung vor weiteren Änderungen neu laden.

Nach dem Update von Sprint 5 kann im Browser eine erneute Anmeldung erforderlich sein. Der Sitzungscookie gilt jetzt für `/api/v1`.

Beim Wechsel in einen anderen Browser-Tab blendet der PC-Client die geschützte Ansicht aus. Bei der Rückkehr prüft er die Sitzung. Mit demselben Konto und unveränderten Rechten öffnet sich die bisherige Ansicht wieder. Die Gemeinschaftsliste wird erst nach erneuter Haushaltsprüfung geladen. Bestätigte Haken kommen aus dem aktuellen Einkauf und lassen sich bis zum Abschluss korrigieren. Die Listenwahl bleibt nur im Speicher des geöffneten Tabs. [Prüfnachweise zu #98](https://github.com/MatthiasBurger-Coder/SmartPantry/issues/98)

### Selbstregistrierung im Backend

Der Anwendungsport [Registration](apps/backend/src/main/java/de/smartpantry/registration/Registration.java) nimmt Anzeigename, E-Mail-Adresse, Passwort, ausdrückliche Zustimmung und optionale Profildaten entgegen. `register` liefert nach erfolgreicher Anlage die UUID. Das Konto wartet mit `PENDING_VERIFICATION` auf die Bestätigung und hat keinen Haushaltszugriff. REST, Oberfläche, Versand, Aktivierung und Anmeldung sind außerhalb von [Issue #2](https://github.com/MatthiasBurger-Coder/SmartPantry/issues/2).

Für [POST /api/v1/users](contracts/README.md) in der lokalen `.env` zusätzlich
`SMARTPANTRY_REPLAY_SECRETS` setzen. Als ersten Wert ein zufälliges Geheimnis
mit mindestens 32 Zeichen verwenden, etwa lokal mit `openssl rand -hex 32`
erzeugen. Niemals ins Repository übernehmen. Bei Rotation das neue Geheimnis
voranstellen und bisherige Werte durch Kommas getrennt für mindestens
24 Stunden nach ihrem letzten Einsatz auf allen Instanzen behalten.
Ohne gültige Konfiguration antwortet der HTTP-Endpunkt mit 503.
Die Telemetrie unter `POST /api/telemetry/logs` benötigt keinen Schlüssel.

Für lokale Versuche die geltende Version der Bedingungen über `SMARTPANTRY_TERMS_VERSION` in der lokalen `.env` setzen und das Backend mit `npm run backend` neu starten. Ohne Version lehnt der Service die Anlage mit `TermsUnavailable` ab. Der Server erfasst den Zeitpunkt der Zustimmung. Ungültige Eingaben führen zu `InvalidInput`. Unterstützte Sprachen über `SMARTPANTRY_SUPPORTED_LOCALES` kommagetrennt konfigurieren. Vorgabe ist ausschließlich `de-DE`. Passwörter umfassen 15 bis 256 Unicode-Codepunkte und dürfen nicht nur aus Leerraum bestehen. Telefonnummer und Typ gemeinsam angeben oder beide weglassen.

Beim Start legt Spring die fehlenden [Tabellen](apps/backend/src/main/resources/schema.sql) an. Der JDBC-Adapter speichert Konto, Zustimmung, Adresse und separate Zugangsdaten mit Argon2id-Hash in einer Transaktion. PostgreSQL entscheidet über die Eindeutigkeit der bereinigten, kleingeschriebenen E-Mail-Adresse auch bei parallelen Anfragen. Nur ein Konflikt auf dieser Adresse ergibt `EmailConflict`. Bei einem Datenbankfehler bricht der Service mit `StorageFailure` ab.

`npm run test:registration` startet ein eigenes [Compose-Projekt](compose.registration.yaml) mit PostgreSQL 18 ohne Hostport. Die Testdaten liegen im Arbeitsspeicher und verschwinden beim Stoppen des Containers. Der Test setzt Uhr und Version selbst und prüft auch konkurrierende Anfragen und den Rollback bei einem Fehler beim Speichern der Zugangsdaten.

`npm run test:testcontainers` wiederholt dieselben PostgreSQL-Fälle mit einem eigenen PostgreSQL-18-Container. Der [Linux-Runner](docs/testcontainers.md) benötigt Zugriff auf den lokalen Docker-Socket. Nur mit vertrauenswürdigem Code verwenden.

### E-Mail-Versand lokal prüfen

`npm run test:mail` startet Mailpit bei Bedarf und führt den Spring-Boot-Integrationstest mit H2 in einem eigenen Container aus. Das funktioniert auch bei laufendem Backend. Beim ersten Start lädt der Testcontainer Gradle und die Abhängigkeiten in einen eigenen Cache.

Der Test sendet eine Nachricht an eine zufällige Adresse unter `example.invalid` und prüft über die Mailpit-API Empfänger, Betreff und Text. Die Nachricht bleibt zur Kontrolle im [Testpostfach](http://127.0.0.1:28025/). Mailpit speichert Nachrichten nur vorübergehend. Beim Entfernen des Containers gehen sie verloren.

Spring Boot verwendet im Compose-Netz `mailpit:1025` ohne Zugangsdaten. Die Weboberfläche und die API teilen sich den lokalen Port 28025. Es ist keine Weiterleitung an externe Empfänger eingerichtet. Der Transporttest ist unabhängig vom [Kontotest](docs/sprint-5.md).

### Aus WSL in Windows-Chrome entwickeln

Unter WSL die Befehle für Backend und Administration aus der Tabelle oben verwenden. Der [Startprozess](scripts/dev.mjs) richtet die [Windows-Brücke](scripts/windows-bridge.mjs) bei jedem Start automatisch ein. Dafür muss auch unter Windows Node.js 24.19 oder neuer installiert und aus WSL mit `node.exe --version` erreichbar sein. Eine separate Installation der Brücke ist nicht nötig.

| Dienst | Adresse in Windows-Chrome | Ziel in WSL |
| --- | --- | --- |
| Administration | [127.0.0.1:35173](http://127.0.0.1:35173) | 127.0.0.1:25173 |
| Backend | [127.0.0.1:38080/api/health](http://127.0.0.1:38080/api/health) | 127.0.0.1:28080 |

Die im Terminal mit `Chrome` markierte Adresse ist reserviert, sobald der Windows-Prozess lauscht. Den Abschluss des jeweiligen Builds abwarten. Mit `npm run bridge:check` aus dem Projektordner beide Wege von Windows bis zum Backend prüfen. In PowerShell funktioniert bei Bedarf auch `node scripts/windows-bridge.mjs --check`.

Die Brücke transportiert TCP-Verbindungen einschließlich WebSockets über die Standardstreams des Windows-Prozesses. Beide Enden bleiben an die lokale Loopback-Adresse gebunden. Ein Wechsel der WSL-IP erfordert keine Konfigurationsänderung. Firewall, `netsh`, Autostart und andere Projekte bleiben unverändert. Strg+C beendet die Weiterleitung zusammen mit dem Dienst und bricht ausstehende Neustartversuche ab. Bei einem direkten Start über Docker oder die einzelnen Workspaces entfällt die Brücke.

Meldet der Check ungültiges JSON, die Zieladresse und die Weiterleitung von `/api` in [Vite](apps/admin/vite.config.js) prüfen. Während Spring Boot startet, kann der Proxy vorübergehend HTTP 502 melden. Erst nach dem Serverstart erneut prüfen.

Bei belegtem Windows-Port zeigt das Terminal `EADDRINUSE`. Den Port prüfen und den betroffenen npm-Befehl nach Freigabe erneut starten. Bei WSL-Startfehlern mit Exitcode 1 versucht die Brücke den Start bis zu zweimal erneut. Bleibt Windows-Interop gestört, zuerst `node.exe --version` aus WSL prüfen. Mit `SMARTPANTRY_BRIDGE=0 npm run admin` lässt sich die Weiterleitung für einen Start deaktivieren. Das funktioniert analog für `backend`.

### Aufteilung und Schnittstellen

Die Administration nutzt CSS, Android die nativen Tokens aus dem [Design-System](packages/design-system/DESIGN.md). Beide Oberflächen folgen der hellen oder dunklen Systemeinstellung.

- Die beiden Oberflächen und der [gemeinsame API-Client](packages/api) bilden npm-Workspaces mit einer Lockdatei. Der Vite-Server der Administration leitet `/api` an Spring Boot weiter. Der Client prüft bei `GET /api/health` den HTTP-Erfolg und das JSON-Feld `status` auf `UP`. Bei einem Ausfall oder nach fünf Sekunden ohne Antwort lässt sich die Prüfung wiederholen.
- Das Backend hat einen eigenen Gradle-Build und alleinigen Zugriff auf PostgreSQL. Die künftige Fachlogik für Einkauf, Vorrat und Empfehlungen bleibt unabhängig von Spring, HTTP, Datenbank und Benutzeroberflächen. Adapter übernehmen die Anbindung.
- Die [Compose-Konfiguration](compose.yaml) ist für die lokale Entwicklung ausgelegt. Backend und Mailpit-Weboberfläche lauschen am Host nur auf Loopback. PostgreSQL und SMTP bleiben intern. PostgreSQL nutzt ein persistentes Volume. Ein eigenes `DB_PASSWORD` lässt sich vor der ersten Initialisierung in einer lokalen `.env` setzen. Für die Entwicklung nur synthetische Daten verwenden.

### Backend mit Gradle entwickeln

Der [Gradle Wrapper](apps/backend/gradle/wrapper/gradle-wrapper.properties) legt Gradle 9.9.4 fest. Mit lokalem JDK 25 lässt sich das Backend auch ohne Docker bauen. Unter Linux und macOS im Verzeichnis `apps/backend` den Befehl `./gradlew build` ausführen, unter Windows `gradlew.bat build`. Für den Serverstart mit PostgreSQL steht im Projektordner `npm run backend` bereit.

Die Bibliotheken und das Spring-Boot-Plugin sind im [Versionskatalog](apps/backend/gradle/libs.versions.toml) definiert. Der Eintrag `spring-boot` legt für das Plugin und die Spring Boot BOM gemeinsam Version 4.2.1 fest. Die BOM bestimmt die Versionen der verwalteten Bibliotheken. Neue Bibliotheken im Katalog eintragen und ihren Alias in [build.gradle.kts](apps/backend/build.gradle.kts) dem passenden Bereich wie `implementation` oder `testRuntimeOnly` zuordnen.

### Prüfen und verwalten

| Befehl | Wirkung |
| --- | --- |
| `npm run check` | Betroffene Tests wie bei Push ausführen. [Auswahl und Voraussetzungen](docs/sprint-2.md#lokal-prüfen) |
| `npm run check -- --all` | Alle Schnelltests aus der [PR- und Releaseprüfung](docs/ci.md) ausführen |
| `npm run verify` | API-Client testen, beide Oberflächen bauen und das Backend mit H2 testen und paketieren. Docker muss laufen, PostgreSQL kann gestoppt bleiben. |
| `npm run coverage` und `npm run coverage:android` | Vitest/V8 für Web und gemeinsame Pakete sowie Jest für Android getrennt auswerten |
| `npm run mutation` | Stryker-Pilot für Health und Statusanzeige. [Messumfang und Grenzen](docs/sprint-2.md) |
| `bash scripts/check-postgres.sh` | [PostgreSQL-Gegenproben](docs/testcontainers.md) mit Docker auf isoliertem Linux-Host |
| `npm run build` | Admin nach `apps/admin/dist` bauen, TSX prüfen und Android-Bundle in `apps/mobile/dist` erzeugen |
| `npm test` | Node, Vitest für Admin und Verträge, Jest für Android und Importgrenzen prüfen |
| `npm run test:smoke` und `npm run test:e2e` | Chromium mit isoliertem Spring Boot und PostgreSQL prüfen. Vorher `npx playwright install chromium --only-shell` ausführen. |
| `docker compose ps` | Zustand der lokalen Dienste anzeigen |
| `curl http://127.0.0.1:28080/api/health` | Serverstatus abrufen. Der neu erstellte Backend-Dienst speichert keine Docker-Logkopie. [Fehlerausgabe und Betrieb](docs/qa-backend.md) |
| `docker compose restart backend` | Backend nach Java-Änderungen neu kompilieren und starten |
| `docker compose exec db psql -U smartpantry -d smartpantry` | Lokale Datenbankkonsole öffnen |
| `docker compose down` | Server, Mailpit und Datenbank entfernen, PostgreSQL-Daten und Gradle-Caches in Volumes behalten |

Die [gemeinsame Prüfung mit dem Android-Emulator](docs/android.md#gemeinsamer-ausfalltest) ergänzt den Chromium-Lauf. Die Entwicklungsserver der Oberflächen lassen sich jeweils mit Strg+C stoppen.

## Beispiel aus dem Alltag

Ein Haushalt verbraucht monatlich 1 kg Kaffee und hat noch 1,5 kg im Schrank. Er möchte höchstens vier Monatsvorräte lagern. Ein regionaler Markt bietet die 1-kg-Packung für 9,99 € an. Der Haushalt hat in den vergangenen 90 Tagen im Schnitt 14,99 €/kg bezahlt.

> **Empfehlung im Beispiel – zwei Packungen kaufen.** Sie kosten zusammen 19,98 €. Gegenüber dem bisherigen Preis spart der Haushalt 10,00 € vor zusätzlichen Fahrtkosten. Der Vorrat reicht anschließend etwa dreieinhalb Monate.

Bis zur Lagergrenze von 4 kg bleiben 2,5 kg frei. Eine dritte Packung würde diese Grenze überschreiten. Sind im Budget nur noch 15 € verfügbar, sinkt die Empfehlung auf **eine Packung**. Die vorgeschlagene Menge lässt sich direkt auf die gemeinsame Liste übernehmen.

## Vom Einkaufszettel zum Vorrat

1. **Gemeinsam planen.** Beide Personen ergänzen die Liste per Text, Sprache oder Barcode. Beim Einkauf sehen sie auf beiden Handys, was schon im Wagen liegt.
2. **Einkauf erfassen.** Eine Person scannt den Kassenbon, importiert ein Bild oder PDF oder trägt den Einkauf von Hand ein. Die App liest Händler, Filiale, Datum, Artikel, Mengen, Packungsgrößen, Preise, Rabatte und Pfand aus.
3. **Bon prüfen.** Die App markiert unklare Zeilen, mögliche Duplikate und Abweichungen von der Endsumme. Am Handy oder am PC lassen sich die Angaben mit dem Original vergleichen und korrigieren.
4. **Einmalig buchen.** Erst die Bestätigung aktualisiert Einkaufshistorie, Preise und Bestand und hakt passende Listeneinträge ab. Auch wenn beide Personen denselben Bon bestätigen, darf der Einkauf nur einmal zählen.
5. **Verbrauch schätzen.** Aufgebrauchte Packungen, entsorgte Mengen und Bestandskorrekturen helfen, die Reichweite zu bestimmen. Ein Großeinkauf erhöht den Vorrat und lässt die bisherige Verbrauchsschätzung zunächst unverändert.

### Lange Kassenbons scannen

Für kurze Bons genügt ein Foto. Bei langen Bons führt die App durch mehrere überlappende Aufnahmen oder einen fortlaufenden Videoscan vom Bonkopf bis zur Endsumme. Unscharfe oder fehlende Abschnitte lassen sich gezielt nachscannen.

Beim Zusammenfügen zählt dieselbe Zeile aus zwei Aufnahmen nur einmal. Steht ein Artikel zweimal auf dem Papier, bleiben beide Positionen erhalten. Die App vergleicht die Artikelsumme abzüglich Rabatten und zuzüglich Pfand mit der Endsumme. Unsichere Zeilen bleiben auch bei passender Summe markiert.

## Regionale Angebote bewerten

Der erste Test ist für **Forchheim und Weilersbach** mit manuell erfassten Angeboten oder einem bereitgestellten Prospekt geplant. Vor der automatischen Anbindung muss für jede Quelle geklärt sein, welche Daten verfügbar sind und wie sie genutzt werden dürfen.

| Frage | Grundlage der Empfehlung |
| --- | --- |
| Passt das Produkt? | Barcode, Marke, Sorte und Packungsinhalt abgleichen. Nur ausdrücklich erlaubte Alternativen einbeziehen. |
| Gilt der Preis für uns? | Filiale, Zeitraum, Coupon, Kundenkarte, Mindestmenge und Abgabelimit prüfen. Quelle und Aktualisierungszeit anzeigen. |
| Wie günstig ist das Angebot? | Je kg, Liter, Stück oder Waschladung vergleichen und Pfand separat ausweisen. Als persönlichen Vergleichspreis die bezahlte Gesamtsumme der letzten 90 Tage durch die gekaufte Gesamtmenge teilen. |
| Wie viel brauchen wir? | Ganze Packungen anhand von Verbrauch, Bestand, Lagerplatz, Haltbarkeit und Restbudget berechnen. Die entscheidende Grenze anzeigen. |
| Lohnt sich die Fahrt? | Zusätzliche Fahrtkosten einmal je Tour abziehen. Bei zu hohen Kosten das Angebot für die nächste geplante Fahrt vormerken. |

Ohne eigene Preishistorie lässt sich keine persönliche Ersparnis belegen. Erwartete Aktionen sind Prognosen. Reicht der Vorrat voraussichtlich bis dahin, kann die App ans erneute Prüfen erinnern. Andernfalls schlägt sie eine Menge zur Überbrückung vor.

Die Budgetübersicht trennt mögliche Preisvorteile, belegte Einsparungen und tatsächliche Ausgaben. Zusätzliche Fahrten und verdorbene Vorräte fließen in die Bilanz ein.

## Technischer Entwurf

- **Mobil** – Eine native Android-App mit Expo und React Native für Einkaufsliste, Bonaufnahme, Vorräte und Empfehlungen.
- **Am PC** – Der separate React-Prototyp zeigt die Bonprüfung und die Verwaltung von Produkten, Beständen, Angeboten und Budget mit Beispieldaten.
- **Backend** – Spring Boot und PostgreSQL. Die hexagonale Architektur trennt die Fachlogik für Einkäufe, Vorräte und Empfehlungen von der Texterkennung, den Prospektquellen und den Benachrichtigungen.
- **Bonerkennung** – OpenCV und PaddleOCR sind mögliche Werkzeuge für Bildverarbeitung und Texterkennung. Optional kann Cognitive Gateway bei unklaren Artikelkürzeln helfen.
- **Betrieb** – Ein eigenständiges Docker-Deployment soll den Betrieb unabhängig von Tiny Swarm World ermöglichen.

Nur berechtigte Haushaltsmitglieder dürfen Bonbilder einsehen. Zahlungsinformationen werden für die Einkaufshistorie nicht benötigt. Nach der Prüfung sollen sich die Bilder löschen lassen, während die bestätigten Positionen erhalten bleiben.

## Geplanter Entwicklungsablauf

| Epics | Ziel |
| --- | --- |
| 01–03 | Projektgrundlage, getrennte Benutzerkonten im gemeinsamen Haushalt und synchronisierte Einkaufsliste |
| 04–06 | Bonerfassung und Korrekturen, Produktdaten, persönliche Preishistorie, Vorräte und Haltbarkeit |
| 07–08 | Regionale Prospekte, Gültigkeit, Grundpreise und Kaufbedingungen |
| 09–10 | Verbrauchsprognosen mit einfachen Mittelwerten vergleichen und Kaufmengen begründen |
| 11–12 | Benachrichtigungen, Erinnerungen, Haushaltsbudget und überprüfbare Sparstatistik |
| 13–14 | Optionaler Adapter für Cognitive Gateway und Deployment auf Tiny Swarm World |

## Erster Praxistest

Für den ersten Durchlauf sind zwei Handys, ein echter Bon und ein aktueller regionaler Prospekt vorgesehen. Als Testprodukte dienen Kaffee, Milch und Katzenfutter.

- [ ] Beide Personen sehen dieselbe Liste und jede bestätigte Änderung.
- [ ] Ein zweimal fotografierter Bon erhöht den Bestand nur einmal.
- [ ] Zwei identische Artikel an einer Bildüberlappung bleiben nach dem Nachscannen einer Lücke als zwei Positionen erhalten.
- [ ] Die App vergleicht Kaffee in 500-g- und 1-kg-Packungen anhand des Kilopreises.
- [ ] Abgelaufene Angebote und nicht nutzbare Coupons lösen keine Kaufempfehlung aus.
- [ ] Das Kaffeebeispiel ergibt zwei Packungen und bei 15 € Restbudget eine Packung.
- [ ] Nach einer Bestandskorrektur sehen beide Personen die aktualisierte Empfehlung.

## KI-gestützte Entwicklung

SmartPantry verwendet die Entwicklungsworkflows aus
[ai-capabilities](https://github.com/MatthiasBurger-Coder/ai-capabilities).
Die [Projektregeln](AGENTS.md) legen die verwendete Version fest und zeigen,
welche Workflows für Planung, Umsetzung, Prüfung und Auslieferung gelten.

### Lokale API-Dokumentation

Für [#51](docs/sprint-5.md) in der lokalen `.env` zusätzlich `SMARTPANTRY_DOCS=true` setzen und mit `npm run backend` neu starten. [Swagger UI](http://127.0.0.1:28080/swagger-ui/index.html) lädt [den Vertrag](http://127.0.0.1:28080/openapi.json) vom selben Server. Unter Windows mit WSL die [Brücke](http://127.0.0.1:38080/swagger-ui/index.html) verwenden. Ohne Aktivierung sind beide Routen abgeschaltet.

Unter „Try it out“ zuerst GET /api/health ausführen. Für POST /api/v1/users eine neue UUIDv4 als Idempotency-Key und das Vertragsbeispiel mit einer frischen Adresse wie `test-01@example.invalid` verwenden. Die Registrierung schreibt echte Testdaten. Nur in einer isolierten Entwicklungsumgebung verwenden. Mit `node scripts/check-swagger.mjs http://127.0.0.1:28080` den Browserlauf wiederholen, bei abgeschalteter Dokumentation `--disabled` ergänzen.
