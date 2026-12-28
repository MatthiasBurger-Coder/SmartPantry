# Individuelle und gemeinsame Mengen · Abnahme von #79

Aufbauend auf den Positionen aus `61fefcc` und den Oberflächen aus
`39a8aee` und `22c7247` gelten die in
[#79 festgelegten Bearbeitungsrechte](https://github.com/MatthiasBurger-Coder/SmartPantry/issues/79).
Die Prüfung verwendet ausschließlich synthetische Konten.

| Kriterium | Soll und beobachtetes Ergebnis |
| --- | --- |
| A1 | Für ein weiteres Glas stehen Zusammenfassen, getrennt hinzufügen und Abbrechen zur Auswahl. Vor der Bestätigung bleiben beide Listen und die getrennten Anteile erhalten. Der Datenbanktest vergleicht den gemeinsamen Stand vor und nach dem ungeklärten Treffer. Die Oberflächentests prüfen Abbruch und Wiederholung. |
| A2 | Ein Glas für Alex und eines für Lisa erscheinen nach dem Zusammenfassen als zwei Stück. Lisa kann ihren offenen Anteil auf null setzen. Alex’ Anteil bleibt erhalten. Der PostgreSQL-Fall prüft die Anteile anhand ihrer IDs. |
| A3 | Beide Rollen können die gemeinsame Bezeichnung ändern. Nach Entfernen der letzten offenen Menge entfällt die Position, sofern kein Haken verbleibt. Wird eine Position mit einem abgehakten Glas entfernt, bleibt dieses Stück bis zum Abschluss mit derselben Anteils-ID im Korb. |
| A4 · Berechtigung | Mitglieder und Admin bearbeiten Mengen für alle. Für den persönlichen Anteil dürfen nur die zugeordnete Person und der Admin Mengen ändern oder löschen. Der PostgreSQL-Test legt einen Eigenbedarf, Lisas Anteil und einen gemeinsamen Anteil in derselben Position an. Beim unberechtigten Löschen der ganzen Position bleiben alle drei unverändert. Berechtigte können die anderen beiden einzeln entfernen. |
| A4 · Zuordnung | Die Erfassung für eine andere Person verwendet die konkrete aktive Mitgliedschaft. Die persönliche Liste gehört der zugeordneten Person. Die Datenbank hält das erfassende Konto getrennt in `created_by` fest. Eine unpassende oder inzwischen ungültige Mitgliedschaft gibt keinen Zugriff. Erneute identische Erfassung liefert dieselbe ID. |

Der Browserlauf verwendet drei unabhängige Chromium-Sitzungen. Sam
erfasst ein Einmachglas für Lisa. In Sams persönlicher Liste erscheint es
nicht. Seine aufgeklappte Zeile bietet weder die Änderung von Lisas Menge
noch das Löschen der Position an. Lisa ändert ihren Anteil auf zwei. Der
Admin ändert ihn auf drei und entfernt die Position nach Bestätigung.

Auf Android 13 (API 33, x86_64, 720 × 1280) erfasst Alex im echten
Mitgliedskonto ein Glas für Lisa. Die getrennten API-Antworten bestätigen
die Zuordnung zu Lisas persönlicher Liste. Nach dem Kontowechsel sieht
Lisa das Glas auch in ihrer privaten Ansicht und ändert seine offene Menge
auf zwei. Admin Pat erhöht sie auf drei und entfernt die Position. Die
App zeigt danach die leere Gemeinschaftsliste. Das
[native Gerätebild](../e2e/android/iteration-8-anteilsrechte.png)
zeigt die für Alex verfügbaren Aktionen an Lisas Anteil.

## Reproduzieren

- `node scripts/check-community.mjs <Vite-Port> <Mailpit-Port> --roles-only` mit einem isolierten Spring-Boot-Backend, PostgreSQL 18 und Mailpit. Der Rollenlauf wurde zweimal erfolgreich ausgeführt.
- Gradle `postgresTest --tests '*PrivateShoppingListPostgresTest'` prüft die Transaktionen und HTTP-Antworten mit einer echten PostgreSQL-18-Datenbank. Der Rollenfall heißt `creatorCannotEditAssignedShareOrDeleteMixedPositionAndCheckedAmountsSurvive`.
- `npx vitest run apps/admin/src/ShoppingPositions.spec.jsx packages/api/contracts.spec.ts` prüft die aufgeklappte Zeile und den OpenAPI-Vertrag für die Auswahl der Mitgliedschaft. Die Anteile für sich selbst und für alle enthalten keine fremde Mitgliedschafts-ID.
- `npx jest --runInBand src/CommunityScreen.test.tsx -t F06` im Android-Arbeitsbereich prüft die Mitgliederauswahl, Mengenänderung und das Entfernen gemischter Positionen. Beide Fälle bestanden, ebenso die Android-Typprüfung.
- Das Android-Gerät verwendete ein mit `expo export --platform android` erzeugtes Hermes-Bundle im lokal signierten Test-APK. SHA-256 der installierten APK war `6f75b5f188f4e407435c3b4bef70fe92f809b6eae87f3e61603af8fe4a04c2c6`. Der gemeinsame Browser- und Gerätefall verwendete das bootJar `fc3ff12e203d5499f17fa1b6d4de76251dcbeb266f13697022c2e13987ac070c`.

Im integrierten Arbeitsstand bestanden alle 54 Webtests und 53
Vertragstests. Gradle `checkPush` bestand mit 91 JUnit-Fällen, die
gefilterte PostgreSQL-18-Suite mit 15 Fällen. Die Migration ergänzt den
Urheber älterer Einträge anhand belegter Erstellaufträge. Ein zunächst
PostgreSQL-spezifisches Update wurde durch eine auch von H2 unterstützte
Abfrage ersetzt.

Die Übernahme von zugeordneten Mengen beim Austritt, der Umgang mit
Haken und die Auflösung werden zusätzlich in #82 und #83 geprüft.
