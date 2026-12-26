# KI-gestützte Entwicklung von SmartPantry

Verwende für jede Entwicklungsaufgabe den Workflow `ac.lifecycle` aus
[ai-capabilities](https://github.com/MatthiasBurger-Coder/ai-capabilities/tree/4742ad5e3859aefe2bb1cc22a3daad898be93584).
Diese Datei legt fest, wie SmartPantry die gemeinsamen Methoden anwendet.

## Einstieg

Lies zuerst den Auftrag, die betroffenen Abschnitte der [README](README.md)
und den Lifecycle. Führe die folgenden Befehle im SmartPantry-Projektordner aus.

```bash
AC=../ai-capabilities
REV=4742ad5e3859aefe2bb1cc22a3daad898be93584
git -C "$AC" show "$REV:workflows/ai-assisted-software-lifecycle/WORKFLOW.md"
```

Lies weitere Dateien mit demselben Git-Befehl und angepasstem Pfad.
Löse relative Verweise ausgehend von der jeweiligen Quelldatei auf.
Fehlt das lokale Repository, verwende den oben verlinkten GitHub-Stand.
Ist auch dieser nicht erreichbar, benenne die fehlende Grundlage und
bearbeite die davon unabhängigen Teile. Aktualisiere die Revision nur
durch eine bewusste Änderung dieser Datei nach Prüfung der Unterschiede.

## Auswahl je Aufgabe

Die folgenden Namen bezeichnen Verzeichnisse unter `workflows/`.
Lies jeweils die passende `WORKFLOW.md` und die für die Aufgabe benötigten
Referenzen. Der Lifecycle bestimmt den Umfang der Prüfung.

| Anlass | Workflow | Ergebnis für SmartPantry |
| --- | --- | --- |
| Produktidee oder Verhaltensänderung | `requirements-to-evidence` | Nutzerbedarf, Akzeptanzbeispiele und zugehörige Tests |
| Epic oder Ticket planen | `agile-work-management` | Abgrenzung, Abhängigkeiten und nächster prüfbarer Schritt |
| Änderung an Architektur, Daten oder Schnittstellen | `architecture-design` | Begründete Entscheidung mit Auswirkungen auf die betroffenen Komponenten |
| Wesentliche offene Fragen mit mehreren Perspektiven | `five-amigos-round-table` | Abweichende Einschätzungen und offene Entscheidungen |
| Dokumentation in jeder Phase | `documentation-as-code` | Quellen, Projektstand und Nachweise konsistent halten |
| Git-Auslieferung oder Wiederherstellung | `git-delivery` | Ausgangsstand, erlaubte Aktion und verifiziertes Ergebnis |

## Projektregeln

- Schreibe die Projektdokumentation auf Deutsch. Unterscheide geplantes,
  implementiertes und tatsächlich geprüftes Verhalten. Die README beschreibt
  die Produktidee und den ersten Praxistest. Der aktuelle Auftrag und
  bestätigte Entscheidungen konkretisieren den Umfang.
- Prüfe bei fachlichen Änderungen die betroffenen Regeln mit konkreten
  Beispielen. Beim Bonimport muss etwa ein erneut eingelesener Bon einmal
  gebucht werden, während zwei gleiche Artikelzeilen erhalten bleiben.
  Verwende für Tests und veröffentlichte Nachweise synthetische Haushaltsdaten.
- Halte bei Architekturänderungen die Fachlogik für Einkauf, Vorrat und
  Empfehlungen unabhängig von Oberfläche, Datenbank und externen Diensten.
- Dokumentiere im Arbeitsbericht oder zugehörigen Ticket den Ausgangsstand,
  die Änderung, ausgeführte Prüfungen, Ergebnisse und offene Risiken.
  Nenne fehlende Testmöglichkeiten ausdrücklich. Bei reinen Textänderungen
  prüfe die betroffenen Aussagen, Verweise und den Git-Diff.
- Der Auftrag bestimmt die Freigabe für Änderungen und Veröffentlichung.
  Die Workflows erteilen keine zusätzlichen Rechte. Produktentscheidungen
  bei ungelösten Zielkonflikten bleiben beim Auftraggeber.
