# Gemeinsamer Einkauf · Epic 008

Stand vom 29.12.2026 auf lokaler Basis `58e0c56` mit vorhandenen Änderungen an den Karten. Umfang und bestätigte Entscheidungen stehen in [#103](https://github.com/MatthiasBurger-Coder/SmartPantry/issues/103) und #104 bis #109. Die früheren Abbildungen der Iteration 8 zeigen den damaligen Auswahlablauf.

## Entscheidungen

- Die Karte übermittelt ihre Positions-ID und alle positiven offenen Mengen je Bedarfs-ID. Der Server vergleicht die Aufteilung unter der Haushaltssperre. Ein anderer Artikel macht den Haken nicht ungültig. Eine Korrektur übermittelt den eigenen Einkauf, dessen angezeigte Kartenanteile und die gewünschten Restmengen im Korb. Die Bestätigung zum Leeren verwendet die beim Öffnen gespeicherte Version.
- Der erste Haken, alle Anteile und die Quittung werden gemeinsam gespeichert. Der Schlüssel besteht aus Haushalt, Mitgliedschaft und Vorgangs-ID. Nach erneuter Rechteprüfung liefert eine Wiederholung den aktuellen Stand, auch nach Rückgabe. Der bisherige Einzelaufruf bleibt für ältere Clients und bereits gespeicherte Einzeländerungen verfügbar.
- Die neue Revision gehört zur Schreibtransaktion. Nach einem Rollback bleibt sie unverändert. Eine aktive Ansicht fragt nach 850 ms jeweils nur den Versionsstand der Mitgliedschaft ab. Der Kontrollaufruf verlängert die Sitzung nicht. Die Liste, die Feldversionen und die offenen Einkäufe werden als gemeinsamer Stand geladen. Der Browser verwirft überholte Antworten, Android serialisiert Änderungen über seinen lokalen Speicher.
- Die Versionsabfrage verwendet dieselben Cookie- und Bearer-Verbindungen wie die REST-API. Dadurch braucht der Client keinen dauerhaften Stream über den Proxy und kann mit jeder Anfrage Rechte und Sitzung prüfen. Der Preis ist ungefähr eine zusätzliche Anfrage pro Sekunde und aktiver Ansicht. Diese Last wurde nicht für viele Haushalte vermessen.
- Android speichert Karten einschließlich der erwarteten Aufteilung vor dem Versand in SQLite. Noch unversandte Haken ohne vorherigen Eigenanteil entfallen bei vollständiger Rückgabe. Nach unklarer Antwort bleibt die ursprüngliche Vorgangs-ID erhalten. Konflikte sperren die abhängigen Folgeaktionen derselben Position. Unabhängige Artikel werden weiter verarbeitet.

## Abnahme mit synthetischen Daten

| #103 | Teilaufgaben und Risiko | Nachweis am Arbeitsstand |
| --- | --- | --- |
| A1–A2 | #104, #107, #108 · kein leerer Einkauf, ein Haken für alle | PostgreSQL, Web und Android prüfen den ersten Haken und die vollständige Aufteilung trotz Personenfilter. |
| A3–A4 | #104, #107, #108 · eigene und fremde Karten auseinanderhalten | Chromium prüft zwei Konten, Rückgabe und Tastatur. Jest prüft fremde Karten und eigene Mengen. |
| A5 | #104, #108 · konkurrierende und wiederholte Übernahme | PostgreSQL prüft 1 + 3 gegen 2 + 2, konkurrierende letzte Packung, Fehler beim zweiten Anteil und Wiederholung nach Rückgabe. Jest prüft Antwortverlust mit Neustart und unabhängiges Brot. |
| A6 | #105, #107, #108 · Mengen erhalten und Abschluss schützen | CardActionTest prüft 1/2/1, Freigabe und erneute Übernahme. PostgreSQL prüft veraltetes Leeren. Chromium prüft Abschluss mit verlorener Antwort. |
| A7 | #106–#109 · Änderungen sichtbar und Eingaben erhalten | Chromium mit zwei Sitzungen, gemeinsame API und native Messung siehe unten. |
| A8 | #106, #109 · Isolation und Leerlauf | PostgreSQL prüft private Anlage und fremde Mitgliedschaft. Web-Komponententest prüft Ausblenden bei Entzug. |
| A9 | #104, #106–#109 · Netzverlust und Neustart | Web-Komponententest trennt Entwurf, Schreibsperre und bestätigten Stand. Android-Tests simulieren Kaltstart, Rückgabe, Konflikt und erneuten Abgleich. |

## Prüfungen

- Java 25 und PostgreSQL 18 im isolierten Compose-Testprojekt, `./gradlew --no-daemon checkPush postgresTest` mit 93 JUnit- und 76 PostgreSQL-Fällen bestanden. Der vollständige Lauf erforderte eine Ergänzung der beiden älteren TRUNCATE-Fixtures um die neuen Tabellen.
- `npm run test:node` in Ubuntu mit 28 Fällen bestanden. Unter Windows war der Aufruf von python3 im Kalibrierungstest nicht verfügbar.
- `npm run test:web` mit 78 (einschließlich der 19 Tests zur Tab-Rückkehr aus #98), `npm run test:shared` mit 124 und `npm run test:android` mit 83 Fällen bestanden. `npm run test:architecture` und `npm run build` einschließlich TSX und Metro erfolgreich.
- `npx playwright test e2e/shopping-cards.spec.mjs` in hell und dunkel mit axe und großer Schrift. `node scripts/check-community.mjs 25175 28026` mit isoliertem Vite-Proxy, Mailpit und echtem Backend.

- Mit `npx stryker run --mutate "packages/api/shoppingCards.js:46:0-55:1" --concurrency 1 --reporters clear-text` erkannte [der Vitest-Fall](../packages/api/shoppingCards.spec.ts) alle 17 Mutationen an Übernahme und Korrektur.
- Der abschließende Lauf `./gradlew --no-daemon checkPush pitShoppingCard` umfasste 94 JUnit-Fälle. Für [CardAction](../apps/backend/src/main/java/de/smartpantry/shopping/CardAction.java) erkannten die Tests alle 14 von PIT erzeugten Mutationen.
- [Mengenprüfung](../scripts/check-shopping-quantities.mjs) mit `node scripts/check-shopping-quantities.mjs 28081 28026` gegen die echte API. Für Alex, Lisa und alle zusammen waren ursprünglich 1/2/1 l offen. Nach dem Haken lagen 1/2/1 l im Korb. Nach der Korrektur blieben 1/1/1 l dort und 0/1/0 l offen. Veraltetes Leeren scheiterte mit HTTP 409. Erneute Übernahme, vollständige Rückgabe, neuer Haken und die Wiederholung der früheren Rückgabe beließen zuletzt 1/2/1 l im Korb. Nach Abschluss mit 1/1/1 l blieb genau Lisas Liter offen. Der Test vergleicht je Anteil die Summe aus offen, reserviert und gekauft mit dem Ausgangswert.
- [Kaltstart](../scripts/check-shopping-cold.mjs) mit `node scripts/check-shopping-cold.mjs emulator-5586 28081 28026 48381`. Die Verbindung zum Testserver wurde durch Entfernen der Portweiterleitung getrennt. Nach dem ersten Prozessstopp waren 4 l Milch und Brot offline verfügbar. Nach dem zweiten Stopp waren beide Haken ausstehend und der Server hatte keinen Korb. Die Änderung von 1 + 3 auf 2 + 2 l führte beim Wiederverbinden zum sichtbaren Milchkonflikt. Der Server meldete ausschließlich eine Brotzeile. Nach dem Ausschluss verschwand die Milch und Android meldete das Ende der Mitgliedschaft.

## Prüfung auf PC und Android

Die Tests verwenden Chromium, Vite, eine lokal gebaute Android-APK für x86_64 und dasselbe Testbackend mit PostgreSQL und Mailpit. Die APK für Zeitmessung und Kaltstart mit der separaten Testkennung `de.smartpantry.mobile.epic` hat SHA-256 `93c402569499d5dd4316c6b64528ca3a973e66a82f4161c79d4b11e4bf5c6964`. Die Befehle setzen ein abgemeldetes Testprofil, die passende Umgebungsvariable `SMARTPANTRY_ANDROID_PACKAGE`, ADB und einen freien weitergeleiteten Port zur API der Test-APK voraus. Alle Komponenten stammen aus dem oben genannten lokalen Arbeitsstand. Die APK für den Test desselben Kontos hat SHA-256 `6dd279864e5109573b16cc469e1b8beaeb5679ba3f81060266a25b5e7fc661c1`. Die Zeitmessungen fanden vor den Änderungen am Umbruch der Überschrift statt. Es gibt keinen gemeinsamen veröffentlichten Abnahme-Commit.

[Messprogramm](../scripts/check-shopping-live.mjs) mit `node scripts/check-shopping-live.mjs emulator-5588 28081 25175 28026 48381`. Je Richtung übernimmt eine Person zehnmal ein Brot und legt es jeweils wieder zurück. Die zweite Person beobachtet den Wechsel auf dem anderen Gerät. Der Proxy misst mit der monotonen Uhr desselben Node-Prozesses. Der Commit liegt zwischen Anfragebeginn und erfolgreichem Antwortkopf. Die Dauer ab Anfragebeginn ist eine obere Grenze. Für Chromium prüft Playwright sowohl das Erscheinen als auch das Verschwinden der Karten und wartet zwei Animationsframes ab. Für Android vergleicht der Test den sichtbaren Bildbereich mit zwei zuvor über die Bedienoberfläche geprüften Referenzbildern. Das erste empfangene Bildpaket begrenzt den Aufnahmezeitpunkt nach oben. Aufnahmeintervall, Rendering und Transport erhöhen die Messwerte. Die Rundung der Zeitpunkte beträgt höchstens 0,5 ms, die Dauer wird aufgerundet.

In einem Vorlauf mit unkomprimierten Bildern belegten 18 von 20 Aufnahmen die Grenze von zwei Sekunden. Die Übertragung verzögerte die nächste Aufnahme. In Gegenrichtung traf die Teststeuerung eine bis auf einen Pixel verdeckte Schaltfläche. Der folgende Lauf verwendet PNG und scrollt angeschnittene Schaltflächen vor dem Tippen ins Bild. Die App blieb unverändert.

In 60 Sekunden Leerlauf wurden für beide Sitzungen zusammen 132 technische Versionsprüfungen und 0 Listen- oder Korbabrufe gezählt. Von Android zum PC waren alle 20 Wechsel binnen zwei Sekunden sichtbar (341 bis 1187 ms). In Gegenrichtung bestätigte der erste PNG-Lauf bei 15 von 20 Wechseln die Frist. Bei fünf Wechseln lag das zweite Bild erst nach 2003 bis 2100 ms vor. Alle Änderungen wurden automatisch sichtbar. Zur genaueren Prüfung beginnt die Aufnahme im Wiederholungslauf mit `--pc-only` gezielt 1450 ms nach Anfragebeginn. Die beiden Läufe werden getrennt ausgewiesen.

| Messlauf | Richtung | ≤ 2 s | Größte gemessene Obergrenze |
| --- | --- | --- | --- |
| 1 · Rohbilder | PC → Android | 18/20 | 3102 ms |
| 2 · PNG, erste Aufnahme nach 950 ms Wartezeit | PC → Android | 15/20 | 2100 ms |
| 2 · Playwright | Android → PC | 20/20 | 1187 ms |
| 3 · PNG, Aufnahme nach 1450 ms ab Anfragebeginn | PC → Android | 20/20 | 1776 ms |

Die [Messwerte](epic-008-messung.csv) enthalten pro Durchgang die drei Zeitpunkte in Millisekunden ab dem jeweiligen Prozessstart sowie die obere Grenze der Dauer. In Lauf 3 lagen die oberen Zeitgrenzen für alle 20 Änderungen auf Android zwischen 1657 und 1776 ms. Die Schwelle aus #109 A10 ist damit für beide Richtungen separat nachgewiesen. Die tatsächliche erste sichtbare Änderung kann deutlich früher liegen. Die Geräte liefen lokal mit Android 13 und einer Verbindung über ADB. Die Ergebnisse erlauben keine Aussage über Mobilfunklatenzen.

### Dasselbe Konto und Netzverlust am PC

Mit `node scripts/check-shopping-live.mjs emulator-5586 28081 25175 28026 48381 --same-account` übernahm Alex das Brot am PC. Auf Android konnte Alex es zurücklegen. Danach begann Alex im Browser eine Umbenennung. Während der Browser offline war, blieb Speichern gesperrt. Auf Android wurde aus Brot „Vollkornbrot“. Nach der Wiederverbindung waren die aktuelle Karte und der ungesendete Text „Entwurf“ gleichzeitig sichtbar. Die API bestätigte „Vollkornbrot“. Der Browser konnte wieder speichern. Die Tests erfordern eine für das Backend konfigurierte Web-Herkunft. Versuche über andere lokale Ports scheiterten bei der Anmeldung.

### Android bei großer Schrift

Bei 320 dp Breite und 150 % Schriftgröße drängte die obere Schaltfläche den Haushaltsnamen in eine schmale Spalte. Eine eigene Zeile mit flexibler Breite allein reichte im Emulator nicht aus. Die finale APK (SHA-256 `58708232d1318b151765740fdf0a51968387fc50326cd753d6121ac402f89eb2`) ordnet den Titel bei höchstens 320 dp oder über 120 % Schriftgröße oberhalb der Aktion an. Der [Bildnachweis vom Emulator](epic-008-android.png) zeigt „Testmarkt“ in einer Zeile. Die vorhandene untere Navigation bricht bei dieser Schriftgröße weiterhin längere Wörter um. Die letzte APK wurde für den Layoutnachweis installiert. Der Zeit- und Offline-Test wurde mit ihr nicht wiederholt.

## Abgrenzung der Nachweise

- **Browser** · Tastatur, Fokus, axe, Hell und Dunkel sowie große Schrift sind in [Playwright](../e2e/shopping-cards.spec.mjs) und im [Gemeinschaftstest](../scripts/check-community.mjs) abgedeckt. Die Rückkehr zum Tab ist zusätzlich in [19 Komponententests](../apps/admin/src/TabReturn.spec.jsx) geprüft. Ein über einen komplett neu geladenen Tab hinaus gespeicherter Eingabeentwurf ist nicht belegt.
- **Android** · Die APK wurde installiert. Geprüft wurden sichtbare Karten, Beschriftungen über UIAutomator, Prozessstopp und Ausfall der API-Verbindung. Ein vollständiger Flugmoduslauf auf zwei Geräten, die Sprachausgabe mit TalkBack und die native Fokusreihenfolge bleiben offen. Der [Jest-Test](../apps/mobile/src/OfflineShopping.test.tsx) prüft Wiederholung nach Antwortverlust sowie die Rücknahme vor dem ersten Versand.
- **Fachliche Abnahme** · Die Mengenprüfung lief auf API-Ebene. Der gesamte Vier-Liter-Ablauf mit Korrektur beim Abschluss wurde nicht auf beiden Oberflächen durchgespielt. Eine unabhängige Abnahme und ein Lasttest stehen aus. Die in Obsidian verlinkte Produktidee war nicht als eigene Notiz verfügbar. Grundlage waren die vorhandenen Einkaufslisten- und GUI-Notizen, README und die konkretisierten Tickets.
