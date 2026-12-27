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

`docker compose -f compose.registration.yaml up --exit-code-from registration` bestand mit 32 Fällen einschließlich der ergänzten Grenz- und Paralleltests in [AccountPostgresTest](../apps/backend/src/test/java/de/smartpantry/http/AccountPostgresTest.java) und [RegistrationPostgresCases](../apps/backend/src/test/java/de/smartpantry/registration/RegistrationPostgresCases.java).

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
