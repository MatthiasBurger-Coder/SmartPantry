# KI-gestützte Entwicklung von SmartPantry

Verwende für jede Entwicklungsaufgabe den Workflow `ac.lifecycle` aus
[ai-capabilities](https://github.com/MatthiasBurger-Coder/ai-capabilities/tree/c46cf6db26d802087a38c2897616ab489961369f).
Diese Datei legt fest, wie SmartPantry die gemeinsamen Methoden anwendet.

## Einstieg

Lies zuerst den Auftrag, die betroffenen Abschnitte der [README](README.md)
und den Lifecycle. Führe die folgenden Befehle im SmartPantry-Projektordner aus.

```bash
AC=../ai-capabilities
REV=c46cf6db26d802087a38c2897616ab489961369f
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
| Fehleranalyse bis zum geprüften Pull Request | `rca-to-pull-request` | Getrennte Ursachen- und Lösungsprüfung je Fehler, Regressionstest und PR-Nachweise |
| Produktidee oder Verhaltensänderung | `requirements-to-evidence` | Nutzerbedarf, Akzeptanzbeispiele und zugehörige Tests |
| Epic oder Ticket planen | `agile-work-management` | Abgrenzung, Abhängigkeiten und nächster prüfbarer Schritt |
| Änderung an Architektur, Daten oder Schnittstellen | `architecture-design` | Begründete Entscheidung mit Auswirkungen auf die betroffenen Komponenten |
| Wesentliche offene Fragen mit mehreren Perspektiven | `five-amigos-round-table` | Abweichende Einschätzungen und offene Entscheidungen |
| Dokumentation in jeder Phase | `documentation-as-code` | Quellen, Projektstand und Nachweise konsistent halten |
| Git-Auslieferung oder Wiederherstellung | `git-delivery` | Ausgangsstand, erlaubte Aktion und verifiziertes Ergebnis |

Für Aufträge von der RCA bis zum PR, etwa #98 und #99 unter #97, verwende
`ac.rca-to-pull-request` aus `workflows/rca-to-pull-request/WORKFLOW.md`
und die zugehörige `handoff.md`. Für die Lösungsprüfung gilt das im
[Review-Profil](https://github.com/MatthiasBurger-Coder/ai-capabilities/blob/c46cf6db26d802087a38c2897616ab489961369f/workflows/ai-assisted-software-lifecycle/references/review-profiles.md)
referenzierte [CG-Verfahren](https://github.com/MatthiasBurger-Coder/Cognitive-Gateway/blob/2bbe67e1e4bba4d99b78a78b9bcf6db5ae6317ec/.agents/skills/rca-three-amigos-resolution/SKILL.md)
mit den SmartPantry-Prüfungen. Prüfe je Ticket den letzten RCA-Bericht
und das Stop-Gate vor jeder Reparatur. Eine reine Diagnose bleibt lesend.
Die Übergabe endet vor dem Merge.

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

## Teststrategie und Definition of Done

Ordne jedem geänderten Akzeptanzkriterium einen konkreten Prüffall mit
erwartetem Ergebnis zu. Wähle die niedrigste Testebene, die den Fehler
zuverlässig erkennt. Ergänze höhere Ebenen für Risiken an Systemgrenzen.
Halte die Zuordnung von Kriterium, Risiko, Test und Ergebnis im Ticket
oder Arbeitsbericht aktuell. Ergänze bei Fehlerkorrekturen einen Regressionstest.

### Zielwerkzeuge

| Prüfung | React-Administration und gemeinsame Pakete | Java-Backend |
| --- | --- | --- |
| Unit und Abdeckung | Vitest mit V8 | JUnit 6 Jupiter mit JaCoCo |
| UI-Komponenten | React Testing Library mit Vitest | entfällt |
| Integration | Vitest, Testing Library und MSW | JUnit, MockMvc und Testcontainers mit PostgreSQL 18 |
| API-Verträge | Client gegen OpenAPI prüfen | Antworten gegen dieselbe Spezifikation prüfen |
| Architektur | dependency-cruiser für Importgrenzen | ArchUnit für Paketgrenzen und Abhängigkeiten |
| E2E, visuelle Regression und Barrierefreiheit | Playwright mit toHaveScreenshot() und axe-core | echtes Backend für E2E |
| Optionale ausführbare BDD-Szenarien | playwright-bdd | Cucumber mit JUnit Platform |
| Mutation | StrykerJS mit Vitest | PIT mit JUnit-Plugin |

Für Android Jest mit jest-expo und React Native Testing Library separat
ausführen. TSX und Metro-Bundle prüfen. Installations-, TalkBack- und
Fokusnachweise am Emulator getrennt von Chromium dokumentieren.

Halte Fachlogik frei von Abhängigkeiten zu Adaptern. Prüfe Datenbankverhalten
wie konkurrierende Schreibzugriffe und Rollback mit PostgreSQL. Nutze H2
für Tests ohne produktspezifische Datenbanksemantik. Erhalte bestehende
Node- und Compose-Tests, solange kein gleichwertiger Ersatz nachgewiesen ist.

### Prüfzeitpunkte und Abschluss

- Lokal und bei jedem Push die betroffenen Unit-, Komponenten- und
  Architekturtests ausführen.
- Bei jedem Pull Request zusätzlich Integration, API-Verträge, Barrierefreiheit
  und kritische E2E-Pfade prüfen. Bei geänderten Fachregeln gezielt
  Mutationstests und gegebenenfalls BDD-Szenarien ausführen.
- Nachtläufe und Releaseprüfungen umfassen alle anwendbaren Prüfungen
  einschließlich vollständiger E2E-, Screenshot-, BDD- und Mutationstests.
  Prüfe visuelle Abweichungen vor einer Aktualisierung der Referenzbilder.
- Für Zeilen, Zweige und Mutation Score gelten zunächst Richtwerte von
  80 %, 75 % und 70 %, für kritische Fachlogik 90 %, 90 % und 85 %.
  Miss zuerst den Ausgangsstand. Prüfe überlebende Mutanten und begründe
  Ausnahmen. Verwende erst kalibrierte, bestätigte Grenzen als Merge-Sperre.
- Prüfe vor dem Einsatz die vorhandenen Skripte und Gradle-Tasks. Die Tabelle
  beschreibt den Zielzustand. Melde fehlende Werkzeuge und ausgefallene
  Prüfungen ausdrücklich. Prüfe insbesondere PIT mit Java 25, Gradle und
  JUnit 6 sowie StrykerJS mit Vitest vor dem Einsatz als Gate.
- Melde ein Kriterium erst als geprüft, wenn die zugehörigen Nachweise für
  den aktuellen Stand vorliegen. Nenne Befehle, Ergebnisse und offene Risiken.
  Für reine Dokumentationsänderungen gilt die Prüfung aus den Projektregeln.
