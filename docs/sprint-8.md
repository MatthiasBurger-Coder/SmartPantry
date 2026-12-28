# Iteration 8 · Gemeinschaften V1

Am 28. Dezember 2026 startete die Umsetzung auf Basis von `aca4a12`.
Im [SmartPantry-Projekt](https://github.com/users/MatthiasBurger-Coder/projects/16)
standen zum Start alle 15 zugeordneten Items auf **In progress**. Der im
[Epic #61](https://github.com/MatthiasBurger-Coder/SmartPantry/issues/61)
eingetragene Planzeitraum ist der 2. bis 15. April 2027.

Der Zwischenstand `e948ad1` umfasste neun abgenommene Tickets (#72, #76,
#77, #78, #80, #81, #86, #87 und #88). Die Prüfungen bis zu diesem Stand
sind unten chronologisch aufgeführt. Das anschließende Refinement klärte
die Rechte, offene Einkäufe, die Privatkopie beim freiwilligen Austritt
und die Regeln für abweichende Gerätezeiten in #79, #82, #83 und #84.

**Fachliche Abnahme.** Der gemeinsame Lauf mit zwei Android-13-Emulatoren,
Chromium und PostgreSQL 18 ist bestanden. Nach Flugmodus, Prozessstopp und
Wiederverbindung zeigte jeder Client ein verbleibendes Glas Marktoliven.
Die gekaufte Teilmenge und das parallel gekaufte Brot erschienen in den
jeweiligen persönlichen Einkaufsarchiven. Für die einzelnen Regeln und
ihre Prüfebenen siehe [F01–F24](iteration-8-fachregeln.md),
[Bearbeitungsrechte](sprint-8-anteilsrechte.md) und
[Austritt und Auflösung](sprint-8-austritt-aufloesung.md).

Die ergänzenden PR-Prüfungen belegen [Tastatur- und TalkBack-Fokus](fokus/iteration-8/review.md)
in beiden Designs sowie [Android-Laufzeitfehler, SQLite-Update und die
Ausschlüsse von Sicherung und Gerätetransfer](android-nachweise-iteration-8.md).

Die bestätigten Regeln für Austritt, Entfernung und Auflösung sind mit
PostgreSQL, Chromium und der installierten Android-App geprüft.
[Abnahme für #82 und #83](sprint-8-austritt-aufloesung.md).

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

## Teilnachweis für #84 A3 und A4

Zwei synthetische Konten übermitteln zuvor vorbereitete Einkäufe erneut.
MockMvc verwendet dabei dieselbe Sitzung wie vor der fachlichen Änderung.

| Fall | Beobachtetes Ergebnis auf PostgreSQL 18 |
| --- | --- |
| Lisa wird entfernt und sendet danach einen Haken, eine eigene Mengenkorrektur und einen Abschluss. | Alle drei Anfragen erhalten 404. Lisas leerer Korb bleibt abgebrochen, ihre Mitgliedschaft bleibt beendet. Ihr privater Eintrag und der gemeinsame Anteil des Admins behalten jeweils zwei Gläser. |
| Alex löst den Haushalt auf und sendet diese drei Änderungen für seinen früheren Korb. | Alle drei Anfragen erhalten 404. Haushalt und Körbe bleiben gelöscht. Alex findet den ursprünglichen Anteil mit zwei Gläsern privat wieder. |
| Alex übermittelt den Haken für ein Glas zweimal. Lisa versucht, dasselbe Glas ihrem Korb zuzuordnen. | Alex erhält beim zweiten Versuch `ALREADY_MARKED` mit unveränderter Version und Menge. Lisa erhält 409 mit `QUANTITY_UNAVAILABLE`. |
| Alex bestätigt ein halbes Glas. Anschließend kommen eine alte Abwahl, eine abweichende Bestätigung und die identische Abschlussbestätigung an. | Die ersten beiden Änderungen erhalten 409. Die Wiederholung liefert das bestehende Archiv, ein halbes Glas bleibt offen. |

Gradle `checkPush` bestand mit 89 JUnit-Fällen. Auf PostgreSQL 18 bestanden
`postgresTest` und `testcontainersTest` mit je 66 Fällen. Die beiden neuen Prüfungen liegen in
`PrivateShoppingListCases`. Der Wiederanlauf eines Android-Geräts mit lokal
gespeicherten Änderungen gehört zu #85 und #89. Für #84 A1/A2 stehen
die Toleranz für abweichende Uhren, Gleichstände und die Rückmeldung bei
unplausibler Gerätezeit zur Entscheidung aus.

## Nachweis für #76 und #78

Stand der Implementierung auf `iteration-8`: PC `ec3127e`, gemeinsame und
private Listen `0dbbdfd`, Haushaltsverwaltung und Android `6234de2`. Die
folgenden Ergebnisse ergänzen den historischen Startbericht.

| Ticket | Soll und beobachtetes Ergebnis | Prüfung |
| --- | --- | --- |
| #76 A1–A3 | Der Admin verwaltet zwei getrennte Links für dieselbe synthetische Adresse. Ersetzen, Widerruf, Ablauf exakt nach 24 Stunden, Wiederholung und der verweigerte Zugriff eines Nichtadmins entsprechen den Vorgaben. | PostgreSQL 18, Gradle `postgresTest` und `testcontainersTest`, je 54 bestandene Fälle im geprüften Stand. |
| #76 A4 | In Chromium wurde der Link in die Zwischenablage kopiert. Android übergab den erzeugten Link an den nativen Teilendialog. Adresse und Linkgeheimnis erschienen bei Erstellung, Anzeige, Vorschau, falscher Adresse und Annahme nicht im aufgezeichneten Anwendungslog. | Chromium gegen Spring Boot, PostgreSQL und Mailpit mit `scripts/check-community.mjs`, Android-Komponententest mit `npm run test:android`, fokussierter MockMvc-Test `invitationRequestsKeepRecipientsAndLinkSecretsOutOfApplicationLogs`. Der Android-Test prüft die Übergabe an das Betriebssystem. |
| #78 A1–A4 | Privater Kaffee bleibt nach Beitritt privat. Das Verschieben teilt einen einzelnen Bedarf ohne seine Notiz. Die persönliche Ansicht zeigt den Haushaltsnamen, der Rückzug betrifft allein den eigenen Anteil. Fremde Artikel und „Für alle“ erhalten keinen persönlichen Eintrag beim Ersteller. Direkte Zugriffe Dritter werden abgewiesen. | PostgreSQL und MockMvc prüfen Daten und Rechte, der Chromium-Test prüft die Ansichten für Alex und Lisa. Android-Komponententests prüfen persönliche und gemeinsame Ansicht, Erstellen für alle und Rückzug. 46 von 46 Android-Tests bestanden. |

## Nachweis für #80 und #81

| Ticket | Soll und beobachtetes Ergebnis | Prüfung |
| --- | --- | --- |
| #80 A1–A3 | Der Haken gehört zum konkreten Bedarf und zum eigenen Korb. Zwei konkurrierende vollständige Reservierungen ergeben einmal Erfolg und einmal 409. Zwei getrennte Teilmengen lassen sich gleichzeitig reservieren. Korrektur und Freigabe betreffen nur den eigenen Korb. Bei einem Konflikt laden beide Clients die belegte Menge und den Namen der einkaufenden Person nach. | Backend `c7aed7a`, PostgreSQL 18 mit zwei Sitzungen, gemeinsam 61 PostgreSQL-Fälle und 89 JUnit-Fälle bestanden. Chromium gegen Spring Boot und Mailpit mit `scripts/check-community.mjs`, Auswahl und Konflikt zusätzlich in Android mit `ShoppingTrips.test.tsx`. |
| #81 A1–A3 | Alex prüft die Auswahl und schließt 0,5 Glas ab. Unbestätigter Tee bleibt offen, Lisas Brot bleibt in ihrem eigenen Korb. Eine Wiederholung nach Antwortverlust ergibt dasselbe Archiv. Ein erzwungener Datenbankfehler lässt Bedarf und Korb vollständig bestehen. Der Abschluss kommt ohne Kassenbon und Bestandsbuchung aus. | Derselbe Backend- und Chromium-Lauf. Nach den letzten Anpassungen bestanden alle sechs betroffenen PostgreSQL-Prüfungen. Android prüft Abbruch, Teilabschluss und dieselbe Wiederholung nach Antwortverlust. 49 Android-Komponententests und TSX-Typprüfung bestanden. |

Der native Online- und Offline-Durchlauf auf zwei Geräten gehört zur
Gesamtabnahme #89.

## Gruppierte Bedarfe auf Android

Für #79 A1–A3 wurde der Dialog mit zwei synthetischen Glasbedarfen geprüft.
Nach „Separat hinzufügen“ und anschließendem Abbruch blieb die Zahl der
Schreibanfragen unverändert. Nach ausdrücklicher Auswahl der bestehenden
Position sendete der Client ihre ID mit. Aufklappen zeigte Alex und Lisa mit
je einem Glas. Eine Korrektur auf null adressierte ausschließlich Alex'
freien Anteil. Die Rechte für fremde Mengen und den Fall „Für alle“ sind
weiterhin für das Refinement vorgemerkt.

`npm run test:android` bestand mit 52 Fällen, `npm run typecheck:android` und
`npm run test:architecture` waren erfolgreich. Die zusätzlichen
Clientvertragsprüfungen für Einladungen und Teilabschlüsse liefen unter Web-
und Android-Sitzungen. `npm run test:shared` bestand mit 119 Fällen.
Die [PC-Prüfung mit Chromium](sprint-8-pc.md) ergänzt die Komponententests.

Der gemeinsame Regressionslauf mit Node 24.19 beinhaltete auch die
Benachrichtigungsansicht und den wiederholten Teilrückzug. Bestanden haben
26 Node-Tests, 119 Tests der gemeinsamen Pakete, 51 Webtests und 54
Android-Komponententests. Die Android-Typprüfung und die Prüfung der
Importgrenzen waren ebenfalls erfolgreich. Geprüft wurde der Stand von
`37d20e8` mit ergänzten deutschen Meldungen für Mengengrenze und
bereits aufgelösten Haushalt.

## Integrierte Abnahme #89

### PC und Android · Haushaltsgründung und Beitritt

Am 28. Dezember 2026 arbeiteten Chromium und die installierte SmartPantry-App
gegen dieselbe Spring-Boot-Instanz mit PostgreSQL 18. Mailpit bestätigte
zwei synthetische Konten. Der Android-13-Emulator (API 33, x86_64,
720 × 1280) verwendete den nativen Sitzungsweg. Die lokal signierte
Release-APK wurde mit `assembleRelease --offline -PreactNativeArchitectures=x86_64`
und der Loopback-Testkonfiguration aus der [Android-Anleitung](android.md)
gebaut. Ihr SHA-256-Wert lautet
`97de27846572763b889e6bdd133a461d817a418ec672d18448d6fc5f5a1a0371`.

1. **#77 · Einladungslink und Anmeldung.** QA Alex gründete in Chromium
   „QA Zuhause“ und erstellte die Einladung für das zweite Konto. Ein
   Android-VIEW-Intent mit dem App-Schema öffnete vor der Anmeldung den
   Einladungskontext. Nach Anmeldung sah QA Lisa den Namen der einladenden
   Person und den Haushaltsnamen. Erst „Beitreten“ führte zur
   [Bestätigung in der nativen App](../e2e/android/iteration-8-beitritt.png).
2. **#72 · Gemeinsamer Stand nach Aktualisierung.** Android zeigte für
   „QA Zuhause“ die Rolle „Mitglied“. Nach „Neu laden“ sah QA Alex am PC
   als Admin das neue Mitglied und änderte den gemeinsamen Namen auf
   „QA Am Markt“. Beim erneuten Öffnen der Haushaltsansicht zeigte Android
   genau diesen Namen, QA Alex als Admin und QA Lisa als Mitglied.
   [Geprüfte native Mitgliederansicht](../e2e/android/iteration-8-haushalt.png).

ADB und UIAutomator bedienten die installierte App. Playwright bediente
Chromium. Native Registrierung, TalkBack und Offlinebetrieb waren
außerhalb dieses Login-Durchlaufs.

### Parallele Online-Einkäufe auf zwei Android-Emulatoren und einem PC

Für #89 A2 bediente UIAutomator die installierte App auf zwei Android-13-Emulatoren
(API 33, 720 × 1280, Version 0.1.3, APK wie oben). Playwright bediente
Chromium 161 unter Windows. Beide nativen Sitzungen und die Browsersitzung
nutzten denselben Testserver mit PostgreSQL 18.

1. QA Alex legte am PC zwei Gläser und ein Brot für alle an. QA Lisa trat
   auf dem ersten Android-Gerät über ihre persönliche Einladung bei und
   speicherte ein Glas in ihrem Korb. [Lisas nativer Korb](../e2e/android/iteration-8-einkauf-glas.png).
2. Auf dem zweiten Android-Gerät sah QA Alex Lisas reserviertes Glas und
   speicherte das Brot im eigenen Korb. Chromium zeigte zeitgleich ein Glas
   bei Lisa und ein Brot bei Alex. [Beide Körbe auf Android](../e2e/android/iteration-8-einkauf-brot.png)
   und [beide Körbe am PC](../e2e/pc/iteration-8-zwei-android-koerbe.png).
3. Nach Lisas „Fertig“ aktualisierte Alex die Einkäufe auf dem zweiten Gerät.
   Sein Brot war weiterhin abgehakt, Lisas Korb war geschlossen. Alex
   bestätigte anschließend das Brot. Beide Geräte und Chromium zeigten
   nach dem Aktualisieren ein verbleibendes Glas.
4. Über die kontogebundene API wurden beide archivierten Einkäufe einzeln
   gelesen. Lisas Abschluss enthielt genau ein Glas, Alex' Abschluss genau
   ein Brot. Beide Konten hatten keinen offenen Korb mehr.

### Android mit Flugmodus und Kaltstart · #85, #88 und #89

Auf einem Android-13-Emulator (API 33, x86_64, 720 × 1280) öffnete QA Lisa
ihren zuvor online begonnenen Einkauf. Im Flugmodus wurde zusätzlich die
API-Weiterleitung des Testgeräts entfernt. Sie wählte zwischen den beiden
namentlichen Empfängern von „Oliven“ den Anteil von QA Alex, hakte zwei
Gläser ab und korrigierte die Menge auf eins. Die App zeigte ein Glas
im eigenen Korb, ein offenes Glas und genau eine ausstehende Änderung.
Der Server führte zu diesem Zeitpunkt null Gläser im Korb. Parallel
bestätigte QA Alex in Chromium ein Brot. [Offlinekorb mit Empfängern und Restmenge](../e2e/android/iteration-8-offline-glas.png).

Nach Prozessstopp und Kaltstart im Flugmodus zeigte die Anmeldeseite
den allgemeinen Hinweis auf wartende Änderungen. Namen, Haushalt,
Artikel und Mengen waren verborgen. Die Wartemeldung setzt eine lokal
zuordenbare, zeitlich noch gültige Sitzung voraus. Nach Wiederherstellung
der Weiterleitung und Ausschalten des Flugmodus prüfte die App die Sitzung
und Mitgliedschaft erneut. Ohne erneutes Speichern stand exakt ein Glas
im Serverkorb. Nach Lisas Abschluss enthielten die zwei kontogebundenen
Archive jeweils nur das Glas bzw. das Brot. [Anmeldeseite nach echtem Offline-Kaltstart](../e2e/android/iteration-8-offline-kaltstart.png).

Die mobile Warteschlange aus `95720eb` speichert den letzten bestätigten
Einkauf mit absoluten Zielmengen im App-Speicher. Konto, Haushalt,
Mitgliedschaft und Einkauf begrenzen jeden Abgleich. Bei bereits
erreichter Zielmenge entfällt der Schreibzugriff. Bei abweichendem Stand
bleibt die Änderung zur Prüfung sichtbar. Backup und Gerätetransfer
schließen das Verzeichnis der Einkaufsdaten aus. Die beim Expo-Prebuild
erzeugten XML-Regeln wurden geprüft. Ein physischer Datentransfer war
kein Teil dieses Gerätelaufs.

Die installierte lokale Test-APK verwendete den nativen x86_64-Releasebau
mit dieser Backup-Konfiguration und ein unter Windows mit
`expo export --platform android` erzeugtes Hermes-Bundle. Android
Build Tools 35 richteten und signierten die Test-APK mit dem
Projekt-Testschlüssel. Der erste Lauf verwendete SHA-256
`a33f4c65356fe55ba3987150fd13c366d5a2dc2db7c2a38cc6b2e4bc798d61f1`.
Die Windows-Testdienste umfassten Java 25, PostgreSQL 18.6, Mailpit und
Chromium. Der zuvor verwendete WSL-Testdienst war während dieses Laufs
nicht erreichbar.

Im zweiten Haushalt wurden zwei persönliche Anteile zu je einem Glas
ausdrücklich zu einer Position zusammengefasst. Android zeigte beide
Empfänger einzeln. Im Flugmodus hakte QA Lisa das Glas für QA Alex ab.
Die gemeinsame Restmenge fiel von zwei auf eins. Nach gleichzeitigem
Brotabschluss in Chromium, Prozessneustart und Wiederverbindung blieb der
Abgleichabschluss beim erneuten Öffnen sichtbar. Abbrechen in der
Abschlussprüfung ließ das abgehakte Glas im Serverkorb. Nach „Fertig“
bestätigten die beiden Archivabfragen getrennt genau das Glas und das Brot.
Ein Glas für QA Lisa blieb auf der Liste. Für diese Prüfung lief der
Stand `856a9fa` mit der Test-APK
`bbb589f7418eb8d04b6d442371eba4d5fa4746cf5a11611d87d401071f552b73`.
[Gruppierte Anteile im Flugmodus](../e2e/android/iteration-8-offline-gruppe.png)
und [bestätigter Abgleich nach Neustart](../e2e/android/iteration-8-abgleich.png).

TalkBack 16.2 fokussierte die beiden Empfängerknöpfe und übergab „Oliven
für QA Alex auswählen, Button“, „Oliven für QA Lisa auswählen, Button“,
„Oliven · gemeinsam noch offen: 1 Glas“, „Offline · Änderungen bleiben
auf diesem Gerät.“ und „Abgleich abgeschlossen.“ an die Sprachsynthese.
Die Prüfung erfasste den TalkBack-Fokus und die tatsächlich übergebenen
Texte, die Aussprache wurde nicht bewertet.

Für den Ausschluss öffnete QA Lisa danach einen neuen leeren Einkauf.
Sie hakte im Flugmodus ihren verbleibenden Anteil ab. Vor Wiederverbindung
entfernte der Admin sie aus dem Haushalt. Android meldete das Ende der
Mitgliedschaft und entfernte Namen, Liste und Korb aus der Ansicht.
Die Abfrage als Admin bestätigte null übernommene Gläser im neuen Einkauf.
[Geräteansicht nach Entzug](../e2e/android/iteration-8-offline-ausschluss.png).

Die Android-Jest-Fälle simulieren zusätzlich die verlorene Schreibantwort,
die wiederholte Übertragung zweier Anteile, eine verworfene Korrektur,
einen abweichenden Serverstand, den Wiedereintritt ins gleiche Haus mit
neuer Mitgliedschaft sowie einen lokalen Sitzungseintrag für ein anderes
Konto. Bei der Übertragung wird die tatsächliche Identität der Mitgliedschaft
geprüft. Der Profilentwurf und der Warenkorb bleiben beim unbestätigten
Kaltstart verborgen. Das Anlegen neuer Bedarfe, der Start eines Einkaufs und
der Abschluss benötigen eine Verbindung. Für abweichende Änderungen fehlt
die Zeitentscheidung aus #84. Der Client hält diese Änderungen sichtbar
zurück, bis der Benutzer den Stand prüft.

Für #88 A1 erstellte der Admin auf Android eine personalisierte
Einladung, öffnete den Systemdialog zum Teilen und brach ihn ab.
Das eingeladene Konto öffnete den Link vor der Registrierung. Es
registrierte sich in der App, bestätigte den Code aus Mailpit und
meldete sich an. Android kehrte zur Einladung zurück. Nach „Ablehnen“
zeigten App und Kontoabfrage, dass kein Haushalt zugeordnet war. Der
frühere Beitrittslauf prüft die Annahme. Der Rollenprüffall im Backend
und die Android-Komponententests sichern die Beschränkung der
Einladungsverwaltung auf Admins ab.

Für #85 A3 und #88 A3 hakte der Admin im Flugmodus Kakao in einem
frischen Einkauf ab. Die App zeigte eine ausstehende Änderung. Nach
Abmeldung, Wiederverbindung und tatsächlichem Wechsel zum neuen Konto
blieb der frühere Serverkorb leer. Geprüft wurde der Ausgang der
Abmeldung. Eine dauerhaft ausstehende Abmeldung wurde hierbei nicht
beobachtet. Android-Zurück verwarf außerdem den ungespeicherten
Vornamen im Profil, die Kontoabfrage bestätigte den unveränderten Wert.
Der separate Einstiegstest auf `a734380` setzt gleichzeitig eine
Serveradresse und den Demomodus. Beide Demoantworten wurden ohne
Netzanfrage angezeigt, die Kontooberfläche blieb geschlossen.

Für den Gerätefall dienten `adb shell cmd connectivity airplane-mode enable`,
`adb reverse --remove tcp:<API-Port>` und
`adb shell am force-stop de.smartpantry.mobile`. Danach wurde die
MainActivity neu gestartet. Vor dem Abschalten des Flugmodus wurde die
API-Weiterleitung wieder eingerichtet. `npm run test:android` bestand mit
68 Fällen in zwölf Suiten, die Android-Typprüfung mit
`npm run typecheck:android` ebenfalls. Für die gemeinsamen Pakete
bestanden unter `npm run test:shared` 119 Fälle. Die
26 Node-Fälle liefen unter WSL erfolgreich. Der Windows-Lauf von
`npm run test:node` erreichte bei der Kalibrierungsprüfung nur den
Python-Verweis auf den Microsoft Store.

| Kriterium | Soll | Nachweis und offene Prüfung |
| --- | --- | --- |
| A1 · Konto und Haushalt | Der Admin gründet, lädt ein und benennt den Haushalt. Nur das eingeladene Konto kann beitreten. | Chromium prüft zwei Links, Ersatz und verbrauchte Links. Die installierte Android-App bestätigt den Beitritt über den personalisierten Link und zeigt dieselben Mitglieder wie Chromium. PostgreSQL und MockMvc prüfen den Ablauf nach 24 Stunden, die fremde Adresse und zwei konkurrierende Beitritte sowie Gründung gegen Beitritt. |
| A2 · Einkauf über Geräte | Ein offline abgehaktes Glas und parallel gekauftes Brot müssen nach Wiederverbindung getrennt im Archiv erscheinen. | Im Onlinelauf verglichen zwei Android-Instanzen und Chromium die getrennten Körbe. Im separaten Flugmoduslauf prüften Android und Chromium die ausdrücklich zusammengefassten Gläser, Kaltstart, Wiederverbindung und die getrennten Abschlüsse. Ein Glas blieb offen. Die integrierte Offlineprüfung lief mit einem Android-Gerät. |
| A3 · Ausscheiden | Bei Austritt, Entfernung und Auflösung bleiben die jeweils vorgesehenen privaten Anteile erhalten. Entzogene Rechte müssen auch nach Wiederverbindung gelten. | Die PostgreSQL-Fälle beginnen mit getrennten Testhaushalten. Sie prüfen bestehende Sitzungen, Wiederholung, neue Mitgliedschaft, private Notizen, Rollback und konkurrierende Auflösung. Der Chromium-Lauf prüft die Dialoge und Listen danach. Im Flugmodus hakte das Mitglied den verbleibenden eigenen Anteil im neuen Einkauf ab. Vor Wiederverbindung entfernte der Admin das Mitglied. Android verwarf die lokale Änderung, entzog die bisherige Ansicht und zeigte den Grund. Der Serverkorb blieb leer. |
| A4 · Abdeckung | Je Fachregel müssen Soll, beobachtete Plattform und verbleibende Lücke erkennbar sein. | Die folgende Zuordnung ergänzt die ticketbezogenen Prüfberichte. Die Geräteberichte belegen die geprüften Online- und Offlinefälle getrennt. Für die offenen Produktentscheidungen, insbesondere die konkurrierende Änderungszeit, fehlt die fachliche Abnahme. |

| Fachregeln | Erwartung | PC und Backend | Android |
| --- | --- | --- | --- |
| F01, F12, F16 | Personalisierte Links, nur ein erfolgreicher Beitritt je Konto | Zwei Links, Ersatz, Ablauf, falsche Adresse, Transaktionsrennen und Wiederholung geprüft. | App-Schema, Rückkehr zur Einladung nach Anmeldung und bestätigter Beitritt sind am Emulator geprüft. Der Transaktionsrenntest verwendet zwei unabhängige Sitzungen. |
| F02–F04 | Haushalt ohne fachliche Größenbegrenzung, gemeinsame und eigene Namen, sichtbare Rollen | Offenes Mitgliedermodell. Tests mit mehreren Konten prüfen Namen, Rollen und die API-Projektion ohne Kontaktdaten. Ein Lasttest für große Haushalte steht aus. Das Profil enthält derzeit kein Bildfeld. | Nach Namensänderung am PC zeigte die native App den neuen gemeinsamen Namen und beide Rollen. |
| F05–F07, F13, F20 | Beim Teilen, Zusammenfassen und Zurückholen bleiben persönliche Anteile und „Für alle“ unterscheidbar. | #78 deckt Sichtbarkeit, private Notizen und Zuordnung ab. In #79 werden persönlich zugeordnete Mengen nach bewusster Auswahl gruppiert und einzeln korrigiert. Rechte an fremden Anteilen und „Für alle“ bleiben im Refinement. | Komponenten prüfen Ansichten, Verschieben, Zurückholen und die drei Entscheidungen „Zusammenfassen“, „Separat“ und „Abbrechen“ mit zwei Gläsern. |
| F08–F11, F24 | Mengen beim Ausscheiden erhalten, Auflösung bestätigen, betroffene Haken schützen | In `3ead5e1` prüfen echte Transaktionen die Rückübertragung, den Verlust einer Bestätigung, veraltete Vorschau und den Abbruch bei Datenbankfehlern. Ein Admin kann nicht regulär austreten. Die Zuständigkeit für fremde Körbe sowie der Anschluss der Kontolöschung aus #1 sind offen. | Bestätigungsdialoge sind komponentengeprüft. Im Flugmodus gespeicherte Haken verschwanden nach der Ausschlussmeldung. Der Serverkorb blieb leer. |
| F17 | Eine kontogebundene Glocke zeigt Hinweise und berücksichtigt entzogene Rechte am Ziel. | Ergebnis und Plattformprüfung werden unter #86 geführt. | Für die native Zugänglichkeit zählt die gesonderte TalkBack-Prüfung. |
| F18, F19, F21, F22 | Teilmengen je Person getrennt abhaken, korrigieren und nur den eigenen Einkauf abschließen. | Onlinepfad mit zwei Konten, Konflikt, Antwortverlust und Archiv gemäß #80/#81 geprüft. | Zwei native Sitzungen reservierten unterschiedliche Artikel und bestätigten jeweils ihren eigenen Einkauf. Nach beiden Abschlüssen zeigten beide Geräte dieselbe Restmenge. Im zusätzlichen Flugmoduslauf mit Chromium wurden Glas und Brot nach Wiederverbindung getrennt archiviert. |
| F14, F15, F23 | Unabhängige Änderungen erhalten, gleichzeitige Änderungen nach Änderungszeit prüfen und offline gespeicherte Änderungen abgleichen. | Zeitplausibilität und Gleichstand aus #84 sind als offene Entscheidungen dokumentiert. | Android behielt die wartende Änderung nach Prozessneustart und übertrug die Zielmenge nach bestätigter Sitzung und Mitgliedschaft. Bei geänderter Basis fordert der Client eine Prüfung. Die Zeitregel aus #84 bleibt offen. |

Backendnachweis für Haushalt und Auflösung auf `3ead5e1`: Gradle
`checkPush` mit 89 bestandenen JUnit-Fällen sowie `postgresTest` und
`testcontainersTest` mit je 58 bestandenen Fällen auf PostgreSQL 18.
Zu diesem Zwischenstand war der gemeinsame Dreigerätelauf für #89 noch ausstehend.

## Abnahme des zeitlichen Abgleichs · #84

| Kriterien | Prüffall | Beobachtetes Ergebnis |
| --- | --- | --- |
| A1, A2 | Alex schreibt um 11 Uhr. Lisas um 10 Uhr offline geänderte Bezeichnung trifft später ein. Danach ändert Lisa eine unabhängige Menge. | Beide Clients lesen Alex’ Bezeichnung und die geänderte Menge. Lisa erhält einen Konflikthinweis mit ihrem verworfenen Wert. Nach Austritt liefert die API den früheren Wert nicht mehr aus. |
| A1, A5 | Zwei Sitzungen ändern gleichzeitig dieselbe Bezeichnung mit exakt gleichem Zeitstempel. Eine unplausible Uhr oder ein fehlender Zeitbezug trifft auf einen zwischenzeitlich geänderten Wert. | Beide Sitzungen sehen den Wert mit der höheren fest gespeicherten Eingangssequenz. Bei einem Uhrfehler bleibt die zwischenzeitliche Änderung erhalten. Ohne konkurrierende Änderung wird der Vorgang mit seiner Eingangszeit gespeichert. |
| A3, A4 | Nach Antwortverlust dieselbe Feldänderung erneut senden, den Schlüssel mit anderem Inhalt verwenden und nach beendeter Mitgliedschaft wiederholen. Einen vor dem Einkauf erfassten Mengenwunsch nach Teilabschluss senden. | Wiederholung liefert dieselbe Quittung und erzeugt keinen weiteren Hinweis. Geänderter Inhalt wird zurückgewiesen. Der beendete Zugriff und die gekaufte Teilmenge bleiben wirksam. |
| A4, A5 | Eine selbst abgehakte Menge ist die Basis einer folgenden Mengenänderung. Nach verlorener Schreibantwort reserviert eine andere Person einen weiteren Anteil. | Der Korbauftrag liefert bei Wiederholung exakt seine ursprünglichen beiden Feldversionen. Eine fremde zwischenzeitliche Reservierung darf die Folgeänderung nicht überschreiben. |

Die MockMvc-Fälle in [PrivateShoppingListCases](../apps/backend/src/test/java/de/smartpantry/http/PrivateShoppingListCases.java)
prüfen den HTTP-Vertrag und die gespeicherten Ergebnisse mit PostgreSQL 18.
Die [Clientvertragstests](../packages/api/contracts.spec.ts) prüfen PC und Android
mit der Feldversion der geöffneten Liste und einer verlorenen Schreibantwort.
Der gezielte Gradle-Lauf `pitShoppingSync` erkannte alle 15 erzeugten
Mutationen der Zeit- und Reihenfolgeregel. Die Tests schließen beide
Fünf-Minuten-Grenzen, mehrere Stunden Offlinezeit und den Vergleich zweier
Zeitstempel innerhalb derselben Millisekunde ein.

## Gemeinsame Schlussprüfung von #85 und #89

Am 28. Dezember 2026 lief der Einkauf gegen ein isoliertes Spring-Boot-Backend
mit Java 25, PostgreSQL 18 und Mailpit. Zwei installierte Android-13-Instanzen
(API 33, x86_64, 720 × 1280) verwendeten dasselbe signierte Test-APK.
Chromium öffnete die PC-Administration über deren Vite-Proxy. Der Backendstand
und die Clientintegration sind in `4c8c745`, die lokale Einkaufslogik in
`ce75b5f` enthalten. SHA-256-Präfixe der geprüften Binärdateien sind
`6338fa948d6e` für das APK und `5d8729384a26` für das JAR.

1. **Gründung und Zugriff (#89 A1).** Drei bestätigte synthetische Konten
   übernahmen die Rollen Admin, Mitglied und Außenstehender. Der Admin gründete
   den Haushalt in Chromium. Zwei persönliche Einladungen bestanden gleichzeitig.
   QA Lisa nahm ihre an. Das außenstehende Konto erhielt HTTP 404 auf die Liste.
   Die Ablaufgrenze von 24 Stunden, die Entwertung weiterer Links für dieselbe
   Adresse und zwei konkurrierende Beitritte sind separat mit kontrollierten
   Zeitpunkten und unabhängigen PostgreSQL-Sitzungen geprüft.
2. **Offline einkaufen (#85 A1, #89 A2).** Beide Android-Geräte und Chromium
   zeigten die ausdrücklich zusammengefasste Position „Oliven · 2 Glas“.
   Zu Beginn gab es keinen offenen Einkauf. Android A schaltete in den
   Flugmodus und trennte die USB-API-Verbindung, hakte das Glas für QA Lisa ab und änderte den
   gemeinsamen Namen auf „Ladenoliven“. Nach `am force-stop` und dem Start
   eines neuen Prozesses zeigte die App beide namentlichen Anteile, Brot,
   ein Glas im eigenen Korb und zwei ausstehende Änderungen in Orange mit
   Text. A korrigierte die Hakenmenge im Flugmodus auf 0,5 und wieder auf 1.
   [Vollständige Liste nach dem Kaltstart](../e2e/android/iteration-8-kaltstart-liste.png)
3. **Automatischer Abgleich (#85 A2, #89 A2).** Der Admin benannte genau
   dieselbe Position später in Chromium in „Marktoliven“ um und schloss
   seinen getrennten Einkauf über ein Brot ab. Nach Wiederverbindung von A
   stand ohne erneutes Speichern ein Glas im eigenen Korb. Die Liste zeigte
   den neueren Namen, ein verbleibendes Glas für QA Alex und den verworfenen
   lokalen Namen „Ladenoliven“ in Blau. Nach Lisas Abschluss zeigten A, B und
   Chromium ein Glas Marktoliven. Die API lieferte jedem Konto genau sein
   eigenes abgeschlossenes Archiv mit jeweils einer Zeile. Beide Zugriffe
   auf das fremde Archiv ergaben HTTP 404. [Geräteabgleich](../e2e/android/iteration-8-konflikt-abgleich.png)
   · [Restmenge in Chromium](../e2e/pc/iteration-8-pc-rest.png)
4. **Entzug (#85 A3).** A hakte den verbleibenden Bedarf in einem neuen
   lokalen Einkauf ab und öffnete ihn nach Prozessstopp wieder im Flugmodus.
   Der Admin entfernte A auf B. A meldete bei Wiederverbindung das Ende der
   Mitgliedschaft und entfernte Haushaltsname, Empfänger und Liste aus der
   Ansicht. Beim nächsten Offline-Kaltstart erschien die Anmeldung.
   PostgreSQL enthielt weiterhin nur die zwei früher abgeschlossenen Einkäufe
   und ein unverändertes Glas. Der Nachweis zum Kontowechsel mit einem
   wartenden Haken ist im vorherigen Geräteabschnitt dokumentiert.
   [Entzugsanzeige am Gerät](../e2e/android/iteration-8-kaltstart-entzug.png)
5. **Statusfarben.** Mit `f9719ed` wurde der bestätigte Abgleich auf grünen
   Text mit grünem Hintergrund umgestellt. Im separaten Gerätedurchgang mit
   APK `9eb838231fa4` erschienen nach echter Wiederverbindung das grüne
   „Abgleich abgeschlossen“ und der blaue verworfene Name gemeinsam.
   [Grüner Abschluss und blauer Konflikt](../e2e/android/iteration-8-abgleich-farben.png)

Auf demselben Farbstand wurde die zuvor bestätigte Hakenmenge von 1
im Flugmodus auf 0,5 geändert und anschließend die Abmeldung ausgelöst.
Nach Wiederverbindung meldete sich ein neues synthetisches Konto an.
Es sah keinen Haushalt. Der ursprüngliche Serverkorb enthielt weiterhin
ein Glas. Die Zwischenanzeige „Abmeldung ausstehend“ konnte in diesem
Durchgang nicht bestätigt werden.

Der wiederholbare [Gerätelauf](../scripts/check-shopping-offline.mjs) nutzt
zwei für den Test reservierte und abgemeldete Emulatoren. Die App erwartet
die lokalen Testports 48380 und 48373. Der Aufruf richtet die USB-Weiterleitungen
auf die angegebenen Hostports ein. Es werden ausschließlich synthetische
Konten angelegt. Anwendung, Chromium, Mailpit und Backend müssen vor dem
Aufruf verfügbar sein.

```text
node scripts/check-shopping-offline.mjs emulator-5594 emulator-5592 48880 48873 48825 e2e
```

Die fokussierten Android-Suiten `OfflineShopping.test.tsx` und
`Profile.test.tsx` bestanden mit 34 Fällen. Sie prüfen abgelaufene oder
abweichende lokale Sitzungen, ausgeschlossene Profilinhalte, Wiederholung
derselben Haken- und Feldaufträge nach Antwortverlust sowie die Reihenfolge
von Haken und Korrektur der offenen Menge. `npm run typecheck:android` bestand.

Für #89 A3 ergänzen die [getrennten Austritts-, Entfernungs- und Auflösungsfälle](sprint-8-austritt-aufloesung.md)
die Geräteprüfung. Sie prüfen unter anderem die einmalige Privatkopie beim
freiwilligen Austritt und den vollständigen Rollback bei Löschfehler.
Für A4 führt die [aktuelle Matrix F01–F24](iteration-8-fachregeln.md) Soll,
PC-/Backend- und Android-Beobachtung je Regel auf. Die Abnahme verwendet
Emulatoren und synthetische Daten. Das Profilmodell für F04 enthält kein
Bildfeld. Für F11 ist die Sperre vor der Löschung eines Admin-Kontos auf
PostgreSQL geprüft. Die Kontoverwaltung aus #1 hat bislang keinen
Kontolöschdialog. Die
separaten TalkBack-Nachweise sind im Gerätebericht von #86/#88 dokumentiert.
