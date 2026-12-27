# Sprint 6 · Mein Profil

Ausgangspunkt war `7e6e285`. Die Sitzung lieferte nur ID und Anzeigename.
Geprüfter Anwendungsstand ist `34dfb4c` für #62, #63 und #64. Das eigene
Profil hat einen [separaten Vertrag](../contracts/README.md#eigenes-profil).
So bleiben Registrierung und Sitzungsantwort klein. Der Server leitet das
Konto aus der Sitzung ab. Die HTTP-Schicht übernimmt Transport und Speicherung,
die [Fachlogik](../apps/backend/src/main/java/de/smartpantry/registration/Profile.java)
prüft die Angaben. Beide Clients verwenden denselben [Formularvergleich](../packages/api/profile.js).

## Prüffälle und Ergebnisse

Alle Fälle verwenden synthetische Daten. Die Tabelle nennt die erwarteten und
beobachteten Ergebnisse. Die Befehle und Grenzen der Prüfungen folgen darunter.

| Kriterium | Risiko und Beleg | Ergebnis |
| --- | --- | --- |
| PRO-1 | Datenverlust bei parallelen Änderungen, [PostgreSQL](../apps/backend/src/test/java/de/smartpantry/http/AccountPostgresCases.java) | Nach erneutem Lesen blieben ausgelassene Felder erhalten. Unabhängige Änderungen aus zwei Sitzungen blieben bestehen. Ein Fehler beim Aktualisieren der Sitzung nahm die Profiländerung zurück. |
| PRO-2 | Teiländerung bei ungültigen Werten, [Fachtests](../apps/backend/src/test/java/de/smartpantry/registration/ProfileTest.java) und MockMvc | Leerer Name, falsche Typen, ungültige Telefonnummer, Land und fehlende Adresspflichtfelder führten zu 400 mit Feldpfad. Auch der gleichzeitig geänderte Name blieb unverändert. |
| PRO-3 | Fremdzugriff, [API-Vertrag](../packages/api/contracts.spec.ts) und MockMvc | Fehlende, abgelaufene und widerrufene Sitzungen ergaben 401, verbotene Ursprünge 403, fremde IDs und gesperrte Felder 400. Beide Konten blieben getrennt. |
| P54-1 und P55-1 | Unbeabsichtigte Änderung, [Web](../apps/admin/src/Profile.spec.jsx) und [Android](../apps/mobile/src/Profile.test.tsx) | Ohne Haushalt waren Profil und Abmeldung erreichbar. E-Mail blieb schreibgeschützt. Abbrechen verwarf den Entwurf ohne PATCH. |
| P54-2 und P55-2 | Unvollständige Adresse und falsche Löschung, [gemeinsame Tests](../packages/api/profile.spec.ts) und [Gerätewechsel mit Sitzungsadapter](../scripts/check-profile.mjs) | Teilanschriften blockierten den Versand. Der bestätigte Name erschien im Konto. Die Postleitzahl mit führender Null, die alphanumerische Hausnummer und der Zusatz blieben beim Löschen der Telefonnummer erhalten. Danach ließ sich die Anschrift vollständig entfernen. |
| P54-3 und P55-3 | Offenlegung über verspätete Antworten, Komponententests und [Browser](../e2e/profile.spec.mjs) | Feldfehler erschienen auf Deutsch. Nach Antwortverlust war ein erneuter Abruf möglich, ohne automatische Wiederholung. 401 und Abmeldung entfernten den Entwurf. Späte GET- und PATCH-Antworten überschrieben das neue Konto nicht. Nach Abmeldung in einem zweiten Tab führte Browser-Zurück zur Anmeldung. |

## Testumgebung

- Java 25 und Gradle unter Windows. `gradlew.bat checkPush pitRegistration pitProfile`
  bestand mit 82 JUnit-Fällen einschließlich ArchUnit. PIT erkannte für die
  ausgewählten negierten Bedingungen 14 von 14 in der Registrierung und
  10 von 10 im Profil.
- PostgreSQL 18 unter Ubuntu in WSL. `docker compose -f compose.registration.yaml up --exit-code-from registration`
  und `docker compose -f compose.testcontainers.yaml run --rm -T runner`
  bestanden mit je 39 Fällen. Ein gemeinsamer Haushalt ist noch nicht modelliert.
  Der Isolationstest verwendet zwei eigenständige Konten.
- Node 24.19 unter WSL. `npm test` bestand mit 26 Node-, 29 Web-, 102 gemeinsamen
  und 31 Android-Tests sowie dependency-cruiser. `npm run build -w @smartpantry/admin`
  und `npm run typecheck:android` bestanden. Für Stryker in einer isolierten
  Kopie die Testauswahl in `vitest.mutation.mjs` auf `packages/api/profile.spec.ts`
  setzen und `npm run mutation -- --mutate packages/api/profile.js` ausführen.
  Nach ergänzten Randfällen erkannte Stryker 114 Mutationen. Vier Mutationen
  führten zu Laufzeitfehlern. Eine überlebte, weil das Entfernen der Verankerung
  des Adresspräfixes bei den geprüften Feldpfaden die Zuordnung nicht änderte.
- Chromium unter Windows mit Node 24.22.1. `npx playwright test e2e/profile.spec.mjs`
  prüfte Tastatur, sichtbaren Fokus und axe mit simulierten Antworten in beiden
  Farbschemata. Beide Läufe bestanden ohne blockierende Befunde.
  `node scripts/check-profile.mjs 35173 38025` prüfte beide Richtungen mit
  echtem Backend, Mailpit und dem Android-Sitzungsadapter unter Node.
  Dafür den [lokalen Kontotest](../README.md#lokaler-kontotest) mit einem
  separaten Compose-Projekt vorbereiten, Mailpit auf 38025 und das Backend
  auf 38081 veröffentlichen. Vite mit `SMARTPANTRY_API_TARGET=http://127.0.0.1:38081`
  auf 127.0.0.1 und Port 35173 starten.

## Gerätewechsel mit installierter App

Für die Prüfung unter Android 13 wurde die App in einer separaten Kopie mit
JDK 21, SDK 37 und Gradle 9.4.1 gebaut. Für Expo `EXPO_PUBLIC_LOCAL_TEST=1`
und `EXPO_PUBLIC_API_URL=http://127.0.0.1:38081` setzen. Nach
`npx expo prebuild --platform android --no-install` im generierten Android-Projekt
nur die applicationId auf `de.smartpantry.mobile.sprint6` ändern. Im Ordner
`android` den Befehl `./gradlew --offline --max-workers=4 -PreactNativeArchitectures=x86_64 assembleRelease`
mit bereits vorhandenen Abhängigkeiten ausführen. Die Release-APK per ADB
installieren und `adb reverse tcp:38081 tcp:38081` einrichten.
SHA-256 der geprüften APK ist `53b8fd3cac0469d06dc513de312884b300194b4808a535290e0b4537ea40926e`.

1. In Chromium ein neues Testkonto registrieren, über Mailpit bestätigen
   und auf beiden Geräten anmelden. Unter „Mein Profil“ am PC eine vollständige
   Anschrift mit Zusatz, Postleitzahl „01067“, Hausnummer „12a“ und eine
   Telefonnummer speichern. Dann nur die Telefonnummer leeren und speichern.
   Zuletzt die Anschrift entfernen und speichern.
2. Nach jedem Speichern die Android-App neu starten und das Profil öffnen.
   Die per ADB ausgelesenen Eingabefelder stimmten bei allen drei Abrufen mit
   dem Soll überein. Für die automatisierte Feldprüfung wurde die Anzeige des
   ersten x86_64-Emulators vorübergehend auf 900 × 4200 vergrößert.
3. Die drei Änderungen unter Android wiederholen. Nach jeder Änderung Chromium
   neu laden und „Mein Profil“ öffnen. Playwright bestätigte alle drei Zustände.
   Der Lauf über ADB und Playwright erfolgte separat vom Node-Sitzungsadapter.
4. Auf dem zweiten Emulator mit 720 × 1280 im hellen und dunklen Design den
   Vornamen bearbeiten. Die Bildschirmtastatur erschien in beiden Fällen.
   Die erste Zurück-Aktion schloss die Tastatur, die zweite verwarf den Entwurf.
   Nach dem erneuten Öffnen war jeweils der ursprüngliche Wert sichtbar.
5. Unter [TalkBack 16.2](android.md#talkback-prüfung-m24) in beiden
   Farbschemata Vor- und Nachname per `adb emu event mouse` erkunden.
   Ein Diagnosefilter des lokalen x86_64-Debug-Builds bestätigte an der
   Übergabe zur Sprachsynthese jeweils den Feldnamen und „Edit box“.
   Die akustische Qualität wurde nicht beurteilt. Die Prüfung umfasst
   ausgewählte Felder und keine vollständige Abnahme mit Hilfstechniken.

## Nachprüfung zu Epic #1 · Sitzungsablauf

Auf `3b80eaf` zeigte der gemeinsame Kontoclient nach 31 simulierten Minuten
weiterhin den Entwurf. Abbrechen führte zum sichtbaren Kontonamen. Der Server
prüfte die Frist bei der nächsten Anfrage korrekt. Die Clients hatten jedoch
keinen Ablaufzeitpunkt und entfernten die Ansicht erst nach einer 401-Antwort.

Der Server liefert jetzt die [verbleibende Zeit](../contracts/README.md#konto-und-sitzung)
auch bei einer bereits laufenden Sitzung. Ein lokaler Timer entfernt Name,
Profil und Entwurf ohne regelmäßige Serverabfragen. Ein verspätetes Ergebnis
kann die Ansicht nicht wiederherstellen. Im Hintergrund verbergen beide
Clients die Ansicht. Bei der Rückkehr geben sie den Entwurf nur nach erfolgreicher
Sitzungsprüfung für dieselbe Konto-ID wieder frei. Ohne Verbindung verwerfen
sie den Entwurf. Eine unterbrochene Speicherung wird nicht automatisch wiederholt.

| Risiko | Regressionstest und Ergebnis |
| --- | --- |
| Leerlauf, angehaltene Timer, verspätete Antwort | [Vitest](../packages/api/session.spec.ts), `npm run test:shared`. Nach 1.799.999 ms noch sichtbar, ab 1.800.000 ms auf beiden Transporten entfernt. Feldfehler verlängerten die Frist nicht. |
| Absolute Grenze trotz Nutzung | [PostgreSQL 18](../apps/backend/src/test/java/de/smartpantry/http/AccountPostgresCases.java), `npm run test:testcontainers`. Nach 48 Intervallen zu 1.799 Sekunden meldete der Server 48.000 ms Restzeit. Nach 24 Stunden folgte 401. |
| Sichtbarkeit beim Wechsel | `npm run test:web` und `npm run test:android` prüften den Tabwechsel mit 401 und die Android-Rückkehr ohne Netz. In beiden Fällen blieben die Daten verborgen. |
| Sperre ohne Eingabe | `npx playwright test e2e/profile.spec.mjs` prüfte Chromium mit kontrollierter Uhr und simulierten API-Antworten. Nach der letzten Minute erschien die Anmeldung ohne Profildaten. |

Die Nachprüfung verwendet Node 24.19 unter Ubuntu in WSL und Java 25 im
Container. Die vorherigen Gerätetests beziehen sich auf die oben genannte
APK. Ein serverseitiger Widerruf auf einem anderen Gerät wird bei der nächsten
Prüfung erkannt. Es gibt keine laufende Übertragung von Widerrufen an die App.

Ein gezielter Stryker-Lauf für `packages/api/account.js:29:2-51:3`
mit `packages/api/session.spec.ts` erkannte nach zusätzlichen Grenz- und
Konkurrenzfällen 23 von 25 Mutationen. Die beiden verbleibenden Varianten
betreffen die optionale Node-Methode `unref` für Timer. Die Testuhr bildet
die Lebensdauer eines Node-Prozesses nicht ab. Der Wert gilt nur für den
geprüften Abschnitt.
