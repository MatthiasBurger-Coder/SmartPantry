# Iteration 8 · Gemeinschaften V1

Am 28. Dezember 2026 startete die Umsetzung auf Basis von `aca4a12`.
Im [SmartPantry-Projekt](https://github.com/users/MatthiasBurger-Coder/projects/16)
stehen alle 15 zugeordneten Items auf **In progress**. Der im
[Epic #61](https://github.com/MatthiasBurger-Coder/SmartPantry/issues/61)
eingetragene Planzeitraum ist der 2. bis 15. April 2027.

Das Sprintziel ist ein gemeinsamer Einkauf von Alex und Lisa. Beide teilen
ausgewählte Bedarfe, kaufen getrennt ein und sehen nach einem Offline-Einkauf
auf Android, welche Mengen noch offen sind.

Für den Umfang gelten die Akzeptanzkriterien in #61 und seinen 15 Sub-Issues.
Das Fachkonzept „Gemeinschaften · Version 1“ ergänzt die Beispiele. Eine
eigenständige Produktidee war im Ideenwiki nicht auffindbar. Die
[README](../README.md) beschreibt den Produktkontext.

## Arbeitsstand zum Start

| Tickets | Begonnen | Nächste Voraussetzung oder offener Umfang |
| --- | --- | --- |
| #72 | Das eigene Konto kann einen Haushalt gründen und seine Rolle abrufen. Eine Wiederholung derselben Gründung liefert denselben Haushalt. | Gemeinsamen Namen ändern, persönlichen Namen setzen und Mitglieder anzeigen. |
| #76, #77 | Ein Admin kann im Backend einen personalisierten Link mit 24 Stunden Gültigkeit erstellen, offene Einladungen auflisten und einzelne widerrufen. | Bearbeiten sowie Kopieren und Teilen in den Clients stehen aus. Annahme mit bestätigter Adresse und konkurrierende Beitritte gehören zu #77. |
| #78 | Ohne Haushalt private Wünsche mit Menge, Einheit und optionaler Notiz anlegen und wieder abrufen. | Bewusstes Verschieben in die Gemeinschaftsliste und die verknüpfte persönliche Ansicht. |
| #79 | Zwei bestätigte Anteile zu je einem Glas ergeben zwei Gläser. Nimmt Lisa ihren Anteil zurück, bleibt Alex’ Glas erhalten. Als Fachregel implementiert. | Anschluss an gemeinsame Listen sowie Rechte für fremde Anteile, stellvertretende Erfassung und „Für alle“. |
| #80, #81 | Die geprüften Mengenregeln aus #79 bilden die Grundlage. | Teilmengen einem Einkauf zuordnen und den eigenen Einkauf abschließen. |
| #82, #83 | Fachfälle für Austritt, Entfernung und Auflösung stehen im Epic. | Behandlung abgehakter Mengen bei Entfernung und Zuständigkeit für offene Einkäufe vor der Auflösung entscheiden. |
| #84, #85, #86 | Szenarien für Abgleich, Android-Offlinebetrieb und Hinweise stehen im Epic. | Für #84 Toleranz, Gleichstand und Rückmeldung bei unplausibler Gerätezeit entscheiden. #85 und #86 verwenden danach den vereinbarten Abgleich. |
| #87, #88 | Beide Clients öffnen Haushalt und private Liste aus der Übersicht. Die API-Verträge liegen in [OpenAPI](../contracts/openapi.json). | Gemeinsame Listen, Einladungswege und weitere Verwaltungsfunktionen integrieren, sobald die zugehörigen Dienste vorliegen. |
| #89 | Plattformübergreifende Prüfung mit synthetischen Konten begonnen. | Die integrierte Abnahme erfordert PC und zwei Android-Geräte, parallele Einkäufe, Offline-Abgleich und den Entzug von Rechten. |

## Prüffälle für den ersten Schnitt

| Kriterium | Soll und Prüfebene |
| --- | --- |
| #72 A1/A2, HH-01/02 | Ohne Gründung liefert GET 204. Zwei Sitzungen, zwei Gründungsversuche und ein erzwungener Datenbankfehler prüfen einmalige und atomare Anlage mit PostgreSQL 18. |
| #76 A1–A3, HH-05 | Mit kontrollierter Uhr ist der Link nach 23:59:59 offen und nach 24 Stunden abgelaufen. Einen von zwei Links für dieselbe Adresse widerrufen, den anderen weiter auflisten. Mitglieder und Außenstehende haben keinen Verwaltungszugriff. |
| #72 A4, #78 A1, HH-04 | Ein fremdes Konto erhält weder die Haushaltsdaten noch die privaten Artikel und Notizen von Alex. Eine mitgesendete fremde Eigentümer-ID wird abgelehnt. Web-Cookie und Android-Bearer werden kontogebunden ausgewertet. |
| #78 A1 | Nach Antwortverlust mit demselben Schlüssel wiederholen. Die Liste enthält einen Eintrag. Geänderte Angaben zum selben Schlüssel führen zu 409. |
| #79 A2 | Vier Unit-Tests für getrennte Anteile, Dezimalmengen, Wiederholung und unterschiedliche Einheiten. Fremde Anteile bleiben beim Rückzug eines eigenen Wunsches erhalten. |
| #87/#88, HH-03 | Angezeigten Haushaltsnamen, Rolle, private Liste, Neuladen und Kontowechsel auf den jeweils geprüften Plattformen vergleichen. Die Zahlen in den Übersichtskacheln stammen aus der Demo. |

Die Gesamtabnahme HH-01 bis HH-10 und die vier Produktentscheidungen aus
#79, #82, #83 und #84 bleiben offen.

## Ausgeführte Prüfungen

Implementierungsstand `556f82b`, synthetische Konten und Einkäufe.

| Umgebung und Befehl | Ergebnis |
| --- | --- |
| Windows, Java 25 · `apps/backend/gradlew.bat -p apps/backend checkPush` | 89 JUnit-Fälle bestanden, einschließlich Fachregeln und Architekturtests. |
| Ubuntu in WSL, Java 25, PostgreSQL 18 · Gradle `postgresTest` und `testcontainersTest` | Je 45 Fälle bestanden. Die Suiten prüfen Gründung, Wiederholung, Rollback, Zugriff und die Einladungsfrist sowie echte HTTP-Antworten gegen OpenAPI. |
| Ubuntu in WSL, Node 24.19 · `npm run test:node`, `npm run test:shared`, `npm run test:web`, `npm run test:architecture` | 26 Node-, 117 Paket- und 41 Webtests bestanden. Die Architekturprüfung bestand. |
| Chromium · `npx playwright test dashboard-demo.spec.mjs profile.spec.mjs` | Acht Browserfälle mit simulierten API-Antworten bestanden. Tastatur und axe wurden an den neuen Formularen sowie an Übersicht und Profil geprüft. |
| Chromium, Vite, Spring Boot, PostgreSQL 18.6 und Mailpit · [check-community.mjs](../scripts/check-community.mjs) mit den isolierten Vite- und Mailpit-Ports | Alex speichert 0,5 kg Kaffee mit Notiz und gründet „Zuhause“. Nach beiden Datenbank-Commits wird die Antwort unterbrochen. Die Wiederholung bestätigt jeweils dieselbe ID. Nach Neuladen sieht Alex seine Daten. Lisa sieht eine leere Liste und keinen Haushalt. Die Datenbank enthält einen Haushalt, eine Mitgliedschaft und einen Eintrag. |
| Android in Ubuntu, Node 24.19 · `npm run test:android`, `npm run typecheck:android` und Metro-Export | Alle 43 Jest-Fälle bestanden. Typprüfung und Android-Bundle erfolgreich. |

Für den aktuellen Stand fehlen die Installation auf einem eigenen Android-Testgerät,
die native Fokus- und TalkBack-Prüfung sowie die Zwei-Geräte-Abnahme. Die
vorhandenen Emulatoren dienen früheren Sprints. Der Offline-Einkauf, der Beitritt
über einen Link und das Teilen von Bedarfen sind weitere offene Teile des Epics.
