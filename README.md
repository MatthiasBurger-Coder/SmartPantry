# SmartPantry

**Was kaufen wir regelmäßig, wo ist es gerade günstig und wie viel lohnt sich auf Vorrat?**

SmartPantry soll diese Fragen für einen gemeinsamen Haushalt beantworten. Die App verbindet eine Einkaufsliste auf zwei Handys mit bestätigten Kassenbons, dem aktuellen Vorrat und regionalen Wochenangeboten. Sie soll erklären, wann sich ein Vorratskauf lohnt, wann eine kleine Menge genügt und wann der Haushalt besser wartet.

**Projektstand** — Das Monorepo enthält ein lauffähiges Entwicklungsgerüst. Die Administration und der Handy-Client prüfen die Verbindung zum Backend. Die unten beschriebenen Haushaltsfunktionen sind geplant. Der separate React-Prototyp für den PC ist weiterhin außerhalb dieses Repositories.

## Lokal entwickeln

Voraussetzungen sind Node.js 24.19 mit npm 11 und Docker mit Compose. Java 25 LTS und Gradle laufen im Container. Im Projektordner einmal `npm ci` ausführen und danach die gewünschten Dienste jeweils in einem eigenen Terminal starten.

| Befehl | Anwendung | Lokale Adresse |
| --- | --- | --- |
| `npm run backend` | [Spring Boot](apps/backend) mit PostgreSQL 18 | [Serverstatus](http://127.0.0.1:28080/api/health) |
| `npm run admin` | [React-Administration](apps/admin) für den PC | [localhost:25173](http://localhost:25173) |
| `npm run mobile` | [Angular-PWA](apps/mobile) für das Handy | [localhost:24200](http://localhost:24200) |

Beim ersten Start lädt der Gradle Wrapper Gradle und die Abhängigkeiten herunter. Sobald der Server bereit ist, zeigen beide Oberflächen nach „Erneut prüfen“ den Status „Server bereit“. Für einen Test auf einem Android-Handy mit eingerichtetem USB-Debugging leitet `adb reverse tcp:24200 tcp:24200` den Port zum Entwicklungsrechner weiter. Anschließend auf dem Handy `http://localhost:24200` öffnen. Der Service Worker ist nur im Produktionsbuild aktiv.

### Aus WSL in Windows-Chrome entwickeln

Unter WSL die drei npm-Befehle aus der Tabelle oben verwenden. Der [Startprozess](scripts/dev.mjs) richtet die [Windows-Brücke](scripts/windows-bridge.mjs) bei jedem Start automatisch ein. Dafür muss auch unter Windows Node.js 24.19 oder neuer installiert und aus WSL mit `node.exe --version` erreichbar sein. Eine separate Installation der Brücke ist nicht nötig.

| Dienst | Adresse in Windows-Chrome | Ziel in WSL |
| --- | --- | --- |
| Handy-Client | [127.0.0.1:34200](http://127.0.0.1:34200) | 127.0.0.1:24200 |
| Administration | [127.0.0.1:35173](http://127.0.0.1:35173) | 127.0.0.1:25173 |
| Backend | [127.0.0.1:38080/api/health](http://127.0.0.1:38080/api/health) | 127.0.0.1:28080 |

Die im Terminal mit `Chrome` markierte Adresse ist reserviert, sobald der Windows-Prozess lauscht. Den Abschluss des jeweiligen Builds abwarten. Mit `npm run bridge:check` aus dem Projektordner alle drei Wege von Windows bis zum Backend prüfen. In PowerShell funktioniert bei Bedarf auch `node scripts/windows-bridge.mjs --check`.

Die Brücke transportiert TCP-Verbindungen einschließlich WebSockets über die Standardstreams des Windows-Prozesses. Beide Enden bleiben an die lokale Loopback-Adresse gebunden. Ein Wechsel der WSL-IP erfordert keine Konfigurationsänderung. Firewall, `netsh`, Autostart und andere Projekte bleiben unverändert. Strg+C beendet die Weiterleitung zusammen mit dem Dienst und bricht ausstehende Neustartversuche ab. Bei einem direkten Start über Docker oder die einzelnen Workspaces entfällt die Brücke.

Meldet der Check ungültiges JSON, die Zieladresse und die Weiterleitung von `/api` in [Angular](apps/mobile/proxy.json) oder [Vite](apps/admin/vite.config.js) prüfen. Während Spring Boot startet, kann der Proxy vorübergehend HTTP 502 melden. Erst nach dem Serverstart erneut prüfen.

Bei belegtem Windows-Port zeigt das Terminal `EADDRINUSE`. Den Port prüfen und den betroffenen npm-Befehl nach Freigabe erneut starten. Bei WSL-Startfehlern mit Exitcode 1 versucht die Brücke den Start bis zu zweimal erneut. Bleibt Windows-Interop gestört, zuerst `node.exe --version` aus WSL prüfen. Mit `SMARTPANTRY_BRIDGE=0 npm run admin` lässt sich die Weiterleitung für einen Start deaktivieren. Das funktioniert analog für `mobile` und `backend`.

### Aufteilung und Schnittstellen

Die React-Administration und der Angular-Client laden dasselbe [Design-System](packages/design-system/DESIGN.md). Farben, Typografie, Logo und Komponentenstile werden in `packages/design-system` gepflegt. Das Layout bleibt bei der jeweiligen Anwendung. Beide Statusseiten folgen der hellen oder dunklen Systemeinstellung.

- Die beiden Oberflächen und der [gemeinsame API-Client](packages/api) bilden npm-Workspaces mit einer Lockdatei. Beide Entwicklungsserver leiten `/api` an Spring Boot weiter. Der Client prüft bei `GET /api/health` den HTTP-Erfolg und das JSON-Feld `status` auf `UP`. Bei einem Ausfall oder nach fünf Sekunden ohne Antwort lässt sich die Prüfung wiederholen.
- Das Backend hat einen eigenen Gradle-Build und alleinigen Zugriff auf PostgreSQL. Die künftige Fachlogik für Einkauf, Vorrat und Empfehlungen bleibt unabhängig von Spring, HTTP, Datenbank und Benutzeroberflächen. Adapter übernehmen die Anbindung.
- Die [Compose-Konfiguration](compose.yaml) ist für die lokale Entwicklung ausgelegt. Nur der Backend-Port wird auf dem Loopback-Interface veröffentlicht. PostgreSQL nutzt ein persistentes Volume. Ein eigenes `DB_PASSWORD` lässt sich vor der ersten Initialisierung in einer lokalen `.env` setzen. Für die Entwicklung nur synthetische Daten verwenden.

### Backend mit Gradle entwickeln

Der [Gradle Wrapper](apps/backend/gradle/wrapper/gradle-wrapper.properties) legt Gradle 9.9.4 fest. Mit lokalem JDK 25 lässt sich das Backend auch ohne Docker bauen. Unter Linux und macOS im Verzeichnis `apps/backend` den Befehl `./gradlew build` ausführen, unter Windows `gradlew.bat build`. Für den Serverstart mit PostgreSQL steht im Projektordner `npm run backend` bereit.

Die Bibliotheken und das Spring-Boot-Plugin sind im [Versionskatalog](apps/backend/gradle/libs.versions.toml) definiert. Der Eintrag `spring-boot` legt für das Plugin und die Spring Boot BOM gemeinsam Version 4.2.1 fest. Die BOM bestimmt die Versionen der verwalteten Bibliotheken. Neue Bibliotheken im Katalog eintragen und ihren Alias in [build.gradle.kts](apps/backend/build.gradle.kts) dem passenden Bereich wie `implementation` oder `testRuntimeOnly` zuordnen.

### Prüfen und verwalten

| Befehl | Wirkung |
| --- | --- |
| `npm run verify` | API-Client testen, beide Oberflächen bauen und das Backend mit H2 testen und paketieren. Docker muss laufen, PostgreSQL kann gestoppt bleiben. |
| `npm run build` | Beide Webanwendungen nach `apps/admin/dist` und `apps/mobile/dist/mobile/browser` bauen |
| `docker compose ps` | Zustand der lokalen Dienste anzeigen |
| `docker compose logs -f backend` | Serverprotokoll verfolgen |
| `docker compose restart backend` | Backend nach Java-Änderungen neu kompilieren und starten |
| `docker compose exec db psql -U smartpantry -d smartpantry` | Lokale Datenbankkonsole öffnen |
| `docker compose down` | Server und Datenbank entfernen, Daten und Gradle-Cache in Volumes behalten |

Die Entwicklungsserver der Oberflächen lassen sich jeweils mit Strg+C stoppen.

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

- **Mobil** – Eine installierbare Angular-PWA für Einkaufsliste, Bonaufnahme, Vorräte und Empfehlungen.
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
