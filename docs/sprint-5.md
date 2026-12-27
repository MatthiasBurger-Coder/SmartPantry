# Sprint 5 – Prüfnachweise

## [#51](https://github.com/MatthiasBurger-Coder/SmartPantry/issues/51) · Lokale API-Dokumentation

Stand `330640f` auf Basis von `709ed3a`. Die vorhandene Gradle-Ressource bleibt die einzige Quelle. Geprüft mit Temurin 25, Gradle 9.9.4, PostgreSQL 18, Mailpit und Chromium in WSL Ubuntu und Windows. Die Prüfdaten waren synthetisch.

| Kriterium und Risiko | Prüfung | Soll und beobachtetes Ergebnis |
| --- | --- | --- |
| API-1/2 · abweichende Kopie | `bash gradlew bootJar test` im Backend-Container und [Browserlauf](../scripts/check-swagger.mjs) | JUnit und ArchUnit bestanden, ausgeliefertes JSON bytegleich. Isolierter Neubau mit geänderter Health-Summary zeigte den neuen Text auf Port 28085. |
| API-3 · falscher Host | `node scripts/check-swagger.mjs http://127.0.0.1:28080` und unter Windows mit Port 38080 über die WSL-Brücke | Beide Male Health 200 UP und Registrierung 201 mit vertragsgültiger UUID am jeweiligen Ursprung. |
| API-4 · defekte Definition | Isoliert ohne Vertrag `bash gradlew processResources`, zusätzlich `vitest run packages/api/contracts.spec.ts` und Browserlauf | Build scheiterte mit „contracts/openapi.json fehlt“. Fehlende Referenz erkannt, 45 Tests bestanden. Bei Ladeabbruch Fehlermeldung ohne Operationen. |
| API-5/6 · ungewollte Veröffentlichung | Browserlauf mit und ohne Aktivierung, für den zweiten Server auf Port 28086 mit `--disabled` | Beide Routen 404 bei Health 200. Aktiv genau die drei Methodik-/Pfadpaare des damaligen Vertrags, keine externen Anfragen trotz URL-Überschreibung. |

Die Prüfung gilt für lokale Entwicklung. Bei Vertragserweiterungen den Browserlauf erneut ausführen.
