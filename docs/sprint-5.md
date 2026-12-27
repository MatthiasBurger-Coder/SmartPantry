# Sprint 5 – Prüfnachweise

## [#51](https://github.com/MatthiasBurger-Coder/SmartPantry/issues/51) · Lokale API-Dokumentation

Stand `330640f` auf Basis von `709ed3a`. Die vorhandene Gradle-Ressource bleibt die einzige Quelle. Geprüft mit Temurin 25, Gradle 9.9.4, PostgreSQL 18, Mailpit und Chromium in WSL Ubuntu und Windows. Die Prüfdaten waren synthetisch.

| Kriterium und Risiko | Prüfung | Soll und beobachtetes Ergebnis |
| --- | --- | --- |
| API-1/2 · abweichende Kopie | `bash gradlew bootJar test` im Backend-Container und [Browserlauf](../scripts/check-swagger.mjs) | JUnit und ArchUnit bestanden, ausgeliefertes JSON bytegleich. Isolierter Neubau mit geänderter Health-Summary zeigte den neuen Text auf Port 28085. |
| API-3 · falscher Host | `node scripts/check-swagger.mjs http://127.0.0.1:28080` und unter Windows mit Port 38080 über die WSL-Brücke | Beide Male Health 200 UP und Registrierung 201 mit vertragsgültiger UUID am jeweiligen Ursprung. |
| API-4 · defekte Definition | Isoliert ohne Vertrag `bash gradlew processResources`, zusätzlich `vitest run packages/api/contracts.spec.ts` und Browserlauf | Build scheiterte mit „contracts/openapi.json fehlt“. Fehlende Referenz erkannt, 45 Tests bestanden. Bei Ladeabbruch Fehlermeldung ohne Operationen. |
| API-5/6 · ungewollte Veröffentlichung | Browserlauf mit und ohne Aktivierung, für den zweiten Server auf Port 28086 mit `--disabled` | Beide Routen 404 bei Health 200. Aktiv genau die drei Kombinationen aus HTTP-Methode und Pfad des damaligen Vertrags, keine externen Anfragen trotz URL-Überschreibung. |

Die Prüfung gilt für lokale Entwicklung. Bei Vertragserweiterungen den Browserlauf erneut ausführen.

## Backend für #52, #53, #54 und #56

Anwendungsstand `de8cdd1`, im gemeinsamen Kandidaten `0a3cac9` unverändert enthalten. Temurin 25, Gradle 9.9.4 und PostgreSQL 18 unter Docker in WSL. `bash gradlew bootJar checkPush pitRegistration` im Backend-Container bestand mit 80 JUnit-Fällen einschließlich ArchUnit. PIT erkannte 18 von 18 Mutationen im bestehenden Pilotumfang der Registrierungsvalidierung. Das misst keine Mutationsabdeckung der neuen Sitzungslogik.

`docker compose -f compose.registration.yaml up --exit-code-from registration` bestand mit 32 Fällen einschließlich der ergänzten Grenz- und Paralleltests in [AccountPostgresCases](../apps/backend/src/test/java/de/smartpantry/http/AccountPostgresCases.java) und [RegistrationPostgresCases](../apps/backend/src/test/java/de/smartpantry/registration/RegistrationPostgresCases.java).

| Zuordnung | Risiko und Prüffall | Soll und Ist |
| --- | --- | --- |
| REGUI-4/5 | Versionswechsel vor und nach Commit, konkurrierende und geänderte Absichten | Bei veralteter Version 409 ohne neuen Versandauftrag. Identischer Retry nach Änderung 201 mit derselben UUID. Abweichende Eingaben 422. |
| MAIL-1/2 | Rollback, konkurrierende Registrierungen, Replay und [Mailpit](../scripts/check-account.mjs) | Je angelegtem Konto ein Auftrag, nach Rollback keiner. Zugestellter Code bestätigt ausschließlich das zugehörige Konto. |
| MAIL-3/4 | SMTP-Testadapter mit Ausfall, zwei Worker, Neustart und Ersatz | Drei Aufrufe mit identischem Code bei 0, 30, 120 Sekunden. Kein Aufruf bei 29 oder 119. Kein Versand der alten Version. Nur ein Versand bei parallel arbeitenden Workern. Nach Erfolg, Ablauf und endgültigem Fehler kein Versandmaterial. |
| VERIFY-1/2 | Zwei Bestätigungen, Ersatz parallel zur Bestätigung, LOCKED und DISABLED | Genau ein Erfolg bei Doppelbestätigung, kein Login. Beim Rennen gewinnt nur eine Änderung. Gesperrte und deaktivierte Konten bleiben unverändert. |
| VERIFY-3/4/5 | Testuhr, führende Null, falsche Codes, unbekannte Empfänger | Neutral 202 bei 59 und 60 Sekunden, nur bei 60 neuer Auftrag. Erfolg nach vier Fehlern bei 899 Sekunden. Ab 900 Sekunden oder fünf Fehlern 422. Bei Überschreitung der Limits 429 mit Retry-After. |
| AUTH-1/2/5 | Anmeldung mit falschem Passwort, unbekannten und gesperrten Konten, Adress- und Quellenlimit | Einheitliche 401, nach fünf bzw. zwanzig Fehlversuchen 429. Nach Bestätigung Identität ohne zusätzliche Rechte. |
| AUTH-3/4/5 | Cookie, Bearer, fremder Origin, HTTP ohne Testmodus, zwei parallele Sitzungen | Secure und HttpOnly im HTTPS-Test. Fremde Quelle 403, kombinierte Zugangsdaten 400. Wiederholtes DELETE 204, nur die betroffene Sitzung gesperrt. Exakt bei 1800 Sekunden Inaktivität oder 86400 Sekunden Gesamtdauer 401. |

Die Prüfung mit SMTP-Fehlern verwendet einen Testadapter. Der echte Versand lief gegen Mailpit. Ein Prozessabbruch direkt zwischen SMTP-Annahme und Datenbank-Commit kann zu einer erneuten Zustellung desselben Codes führen. Die Datenbank enthält bei Erfolg nur den Prüfnachweis. Produktiver Mailversand, Rechtstext und Releasefreigabe gehören nicht zur lokalen Abnahme.

## Gemeinsame Abnahme von #52 bis #58

Der geprüfte Anwendungsstand ist `0a3cac9`. Die Ergänzungen in `c249c44` und `af10005` betreffen Nachweise und Prüfszenarien. Der Vergleich mit `git diff 0a3cac9 af10005 -- apps/backend/src/main apps/admin/src apps/mobile/src packages/api/account.js contracts/openapi.json` zeigt unveränderte Anwendungsquellen. Die folgenden Ergebnisse stammen vom 27.12.2026.

### Wiederholung

1. Einen isolierten Arbeitsstand mit Node 24, npm 11, Docker unter Ubuntu in WSL und den [lokalen Testwerten](../README.md#lokaler-kontotest) vorbereiten. `npm ci`, `npm test`, `npm run typecheck:android` und `npm run build -w @smartpantry/admin` ausführen. Für die folgenden Testdaten ausschließlich das separate Compose-Projekt `sp5` verwenden. `docker compose -p sp5 up -d --wait db mailpit` und `docker compose -p sp5 up backend` ausführen. In einem zweiten Terminal `npm start -w @smartpantry/admin -- --host 127.0.0.1` starten. Die Tests erwarten den PC-Client auf Port 25173, Spring Boot auf 28080 und Mailpit auf 28025.
2. Unter WSL mit installiertem Playwright Chromium `SP_TEST_FIXTURES=1 node scripts/check-account.mjs` ausführen. Die Option verändert ausschließlich die beiden frisch erzeugten Testkonten in der Datenbank von `sp5`. Der [Browserlauf](../scripts/check-account.mjs) setzt für den Ablauftest den Ausgabezeitpunkt zurück. Die exakten Sekunden prüft zusätzlich die JUnit-Testuhr.
3. [Android-APK](android.md) mit lokalem Testmodus, ohne Demo und ohne Diagnose-Start bauen. Im Test liefen zwei x86_64-Emulatoren mit 720 × 1280 Pixeln. Für den separaten Test wurde im generierten Gradle-Projekt nur die applicationId auf `de.smartpantry.mobile.sprint5` geändert. Namespace und Activity blieben gleich. Mit JDK 21, SDK 37, Gradle 9.4.1 und `./gradlew --max-workers=4 -PreactNativeArchitectures=x86_64 assembleRelease` bauen. Die APK per ADB installieren. Die Windows-Brücke muss 38080 auf 28080 weiterleiten. Unter Windows `ANDROID_SERIAL`, `ADB` und bei abweichender Paketkennung `SP_ANDROID_PACKAGE` setzen. Die Weiterleitung mit `adb reverse tcp:28080 tcp:38080` einrichten.
4. `node scripts/check-android-account.mjs` und `node scripts/check-android-account.mjs --cross` ausführen. Der [Gerätewechsel](../scripts/check-android-account.mjs) erfordert unter Windows zusätzlich Playwright Chromium sowie Zugriff auf 25173 und 28025. Er trennt vorübergehend einen eigenen lokalen TCP-Proxy einschließlich bestehender Verbindungen. Das Entfernen der ADB-Regel allein ließ die bestehende Verbindung im ersten Versuch offen. Die Regel wird im Abschlussblock wiederhergestellt.

### Ergebnisse

| Kriterium | Risiko und Prüfung | Soll und beobachtetes Ergebnis |
| --- | --- | --- |
| REGUI-1/4 | Beide Komponenten, Testbedingungen und nicht gesetzte Zustimmung | Formular ohne Zustimmung sendet nichts und meldet die fehlende Zustimmung. Ohne Bedingungen fehlt die Absendeaktion. Neue Version verlangt erneute Zustimmung. |
| REGUI-2/3/5 | [Gemeinsame Tests](../packages/api/account.spec.ts), Chromium mit unterbrochener Antwort, PostgreSQL | Kein Doppelversand. Gleicher Schlüssel bei unveränderter Wiederholung, neuer Schlüssel bei Änderungen und exakt nach 24 Stunden. Erfolg führt zur Bestätigung ohne Sitzung. Fehler zeigen keine Zugangsdaten. |
| VERIFYUI-1/2 | [Android-Komponenten](../apps/mobile/src/Account.test.tsx), Browser und Gerätewechsel | Achtstelliger Code mit führender Null bleibt erhalten. Neutraler Versand, Wartezeit und Retry-After verhindern sofortige Wiederholung. |
| VERIFYUI-3/4 | [Web-Komponenten](../apps/admin/src/Account.spec.jsx), kontrollierter Transport und echte Bestätigung | Nach Antwortverlust keine automatische Wiederholung. Die Anmeldung bleibt erreichbar. Nach Erfolg kein Code und keine private Ansicht. |
| AUTHUI-1/2 | Beide installierten Clients, GET nach Neustart und kontrollierte Fehler | Vor Aktivierung keine Anmeldung. Nach Aktivierung nur Identität und Abmeldung. Beim Neustart zunächst Prüfung. Bei Ausfall oder 401 keine private Ansicht. |
| AUTHUI-3/4 | Browser mit blockierter Route und Android mit unterbrochenem TCP | Die Identität verschwand sofort. Die noch ausstehende Abmeldung blieb nach Neustart sichtbar. Nach Wiederverbindung erneut DELETE, danach Anmeldung und keine alte Sitzung. |
| E2E-1/2/5 | Beide vollständigen Läufe und Wechsel Android → PC → Android | Je Plattform Registrierung, Ablehnung, Mailpit, Bestätigung, Login, erneute Prüfung und Abmeldung erfolgreich. PC forderte nach Ablauf der Sperre Ersatz an. Der alte Code scheiterte. Android meldete sich mit dem bestätigten Konto an. Im isolierten PostgreSQL blieben nach den Läufen null Sitzungen. Abgelaufener Code und deaktiviertes Konto in Chromium abgewiesen. |
| E2E-3/4 | Vollständigkeit und Datenschutz | Ohne Gerätestand blieb die Abnahme während der ersten Browserprüfung offen. Der erste fehlgeschlagene Offline-Versuch zählte nicht als Erfolg. Beide korrigierten Läufe bestanden am selben Anwendungsstand. Der Bericht enthält keine Konto- oder Sitzungsdaten. |

**Bedienung.** Beide Farbschemata in Chromium mit axe ohne schwerwiegende oder kritische Befunde. Tastaturpfad über Anmeldung, Codefeld, Ersatzanforderung und Zurück geprüft. Auf Android wurde TalkBack 16.2 aus der [in Sprint 4 verwendeten Quelle](android.md#talkback-prüfung-m24) mit JDK 17 für x86_64 gebaut. Die Übergabe an die Sprachsynthese enthielt die Felder für E-Mail, Passwort, Anzeigename und Bestätigungscode, die Aktionen für Bestätigung, Ersatz und Rückkehr sowie den geänderten Zustand der Zustimmung. Die akustische Qualität wurde nicht beurteilt.

**Automatische Prüfungen.** 26 Node-, 15 Web-, 80 gemeinsame und 24 Android-Tests bestanden. TypeScript, Metro-Bundle, Web-Build und dependency-cruiser bestanden. Im isolierten Stryker-Lauf mit Vitest für `packages/api/account.spec.ts` und `--mutate packages/api/account.js:96:4-96:100` wurden alle acht Mutationen der Schlüsselgültigkeit erkannt. Beide Swagger-Browserläufe bestanden mit dem erweiterten Vertrag erneut. Die Mutationsergebnisse gelten nur für die genannten Ausschnitte. Keine vollständige Nachtlauf-, Screenshot- oder Releaseprüfung.

### Ergänzung zu PR #60

Beim Abgleich vor dem Merge enthielt der Compose-Lauf 32 Fälle, der Testcontainers-Lauf nur die 17 bisherigen Registrierungsfälle. Die 15 neuen Kontofälle teilen sich jetzt dieselbe Testbasis für beide Umgebungen. Die Prüfung in `scripts/check-postgres.sh` bleibt unverändert. Lokal meldeten `docker compose -f compose.registration.yaml up --exit-code-from registration` und `docker compose -f compose.testcontainers.yaml run --rm -T runner` jeweils 32 erfolgreiche Fälle mit Konkurrenz und Rollback. `checkPush` bestätigte 80 JUnit-Fälle einschließlich ArchUnit.
