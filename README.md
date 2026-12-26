# SmartPantry

**Was kaufen wir regelmäßig, wo ist es gerade günstig und wie viel lohnt sich auf Vorrat?**

SmartPantry soll diese Fragen für einen gemeinsamen Haushalt beantworten. Die App verbindet eine Einkaufsliste auf zwei Handys mit bestätigten Kassenbons, dem aktuellen Vorrat und regionalen Wochenangeboten. Sie soll erklären, wann sich ein Vorratskauf lohnt, wann eine kleine Menge genügt und wann der Haushalt besser wartet.

**Projektstand** — Dieses Repository enthält das Konzept. Die folgenden Funktionen sind geplant. Die Anwendung und der separat entwickelte React-Prototyp für den PC sind hier noch nicht enthalten.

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
