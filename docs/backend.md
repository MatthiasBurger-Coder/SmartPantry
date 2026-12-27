# Backendprüfungen in Sprint 1

Ausgangsstand `4d93de8` mit einem HTTP-Test und ohne Abdeckungsmessung.
Für den jeweiligen Commit dieses Berichts gelten die Läufe unter Linux
mit Temurin 25, Gradle Wrapper 9.9.4, Spring Boot 4.2.1, JUnit Jupiter,
ArchUnit 1.4.1 und JaCoCo 0.8.16. Neue Commits erfordern einen neuen Lauf.

Aus dem Projektstamm in Docker ausführen.

```bash
docker compose run --rm --no-deps backend-test ./gradlew --no-daemon test
npm run test:registration
```

Der erste Befehl erzeugt unter `apps/backend/build/verification` den
JUnit-Bericht in `tests/test/index.html` und die Abdeckung unter
`jacoco/test/{html/index.html,jacocoTestReport.xml}`. Der zweite Befehl
erzeugt unter `apps/backend/build/registration` die getrennten Berichte
in `tests/postgresTest/index.html` und
`jacoco/jacocoPostgresReport/{html/index.html,jacocoPostgresReport.xml}`.
Mit lokalem JDK stehen die Gradle-Berichte unter `apps/backend/build/reports`.
Jeder Bericht bezieht sich auf die letzte Auswahl seiner Suite.
Nach einem gefilterten Lauf den vollständigen Lauf wiederholen.

## Architektur der Registrierung

Im Paket [de.smartpantry.registration](../apps/backend/src/main/java/de/smartpantry/registration)
bleiben die Typen bis auf den Eingangsport paketintern.

| Rolle | Typen | Erlaubte Richtung |
| --- | --- | --- |
| Domäne | Account, UserCredentials, Status, PhoneType, Address, RegistrationValidation | Fachwerte und JDK |
| Anwendung | RegistrationService | Domäne, Uhr, Ports |
| Ports | Registration mit Request, PasswordHasher, AccountStore | Fachwerte, JDK |
| Adapter | JdbcAccountStore | AccountStore, JDBC und Spring-Transaktionen |
| Konfiguration | RegistrationConfiguration | Verdrahtung einschließlich Argon2id und Uhr |

[RegistrationArchitectureTest](../apps/backend/src/test/java/de/smartpantry/registration/RegistrationArchitectureTest.java)
prüft im normalen Testlauf die technische Entkopplung des Kerns.
Die übrigen Richtungen der Tabelle dienen als Entwurfsregeln.

- **QA-16-1** Ein leerer Scan oder eine fehlende Schlüsselklasse lässt den Test scheitern.
  Der Produktionsscan meldet Paket und Klassenzahl im Testbericht. Der JDBC-Adapter
  und die Spring-Konfiguration dürfen technische Abhängigkeiten verwenden.
- **QA-16-2** Drei separate Testklassen hängen jeweils von ApplicationContext,
  Connection oder JdbcAccountStore ab. Für jede muss die Regel mit Angabe der
  Quell- und Zielklasse scheitern. Die Kontrolle mit AccountStore muss bestehen.
  Neue Adapter und weitere Fachpakete benötigen eine Erweiterung der Regel.

## Öffentlicher Healthcheck

- **QA-26-1** [HealthMvcTest](../apps/backend/src/test/java/de/smartpantry/HealthMvcTest.java)
  prüft den Spring-Webkontext mit H2 und MockMvc. Erwartet sind HTTP 200,
  `application/json` und genau `{"status":"UP"}` sowie 404 für einen unbekannten Pfad.
  Der erste Lauf deckte die zusätzlichen Gruppen `liveness` und `readiness` auf.
  Die automatischen Probegruppen sind deshalb in der Anwendung deaktiviert.
  Bei einer künftigen Betriebsanforderung an diese Endpunkte die öffentliche
  Darstellung und das Monitoring gemeinsam prüfen.
- **QA-26-2** Der Test verändert die gelesene Antwort einzeln zu DOWN und
  um interne Komponenten. Beide Varianten müssen die Inhaltsprüfung verletzen,
  das Original muss anschließend bestehen.
- [HealthTest](../apps/backend/src/test/java/de/smartpantry/HealthTest.java)
  prüft ergänzend einen echten HTTP-Aufruf über einen zufälligen Port.
  Beide Tests verwenden eine In-Memory-Datenbank. Transaktionen und
  Eindeutigkeit der Registrierung prüft die separate PostgreSQL-18-Suite.

## Abdeckungsmessung für #42

Alle Produktionsklassen von `main` gehen ohne manuelle Ausschlüsse in
die Messung ein. `test` schließt die Tags `mailpit`, `postgres` und `testcontainers` aus.
`postgresTest` verwendet ausschließlich `postgres` und eigene Ausführungsdaten.
Die Ergebnisse werden getrennt ausgewertet. Die [Testcontainers-Suite](testcontainers.md) hat
einen eigenen Bericht unter `apps/backend/build/testcontainers/jacoco/jacocoTestcontainersReport/`. Die Werte sind keine Merge-Sperre.

**QA-18-1** Für die Ausgangsmessung erhielt der Stand `4d93de8` ausschließlich
die Messkonfiguration. Die Tabelle zeigt abgedeckte im Verhältnis zu allen
Zeilen und Zweigen. Die Paket- und Gesamtsummen aus den HTML-Tabellen
stimmen mit den XML-Zählern LINE und BRANCH überein.

| Auswahl | Paket | Zeilen | Zweige |
| --- | --- | ---: | ---: |
| Ausgangsmessung | de.smartpantry | 1/3 | keine |
| test | de.smartpantry | 10/12 | 6/6 |
| test | de.smartpantry.registration | 71/98 | 69/88 |
| test | insgesamt | 81/110 | 75/94 |
| postgresTest | de.smartpantry.registration | 91/98 | 59/88 |

**QA-18-2** Die beiden Auswahlen im Verzeichnis `apps/backend` nachbauen.
Nach jedem Lauf die Paketzeile `de.smartpantry.registration` vergleichen.

```bash
./gradlew test --tests '*requiresDisplayNamePasswordAndExplicitConsent'
./gradlew test --tests '*requiresDisplayNamePasswordAndExplicitConsent' --tests '*checksEveryAddressComponentAndCountry'
```

Der zweite Fall prüft fehlende Adressbestandteile und ungültige Ländercodes.
Die Zahl der verfehlten Zweige fiel wie erwartet von 73 auf 56 bei jeweils
88 Zweigen. Dabei lief kein PostgreSQL-Test.

## Ergebnis

QA-16-1/2, QA-18-1/2 und QA-26-1/2 bestanden. Im Docker-Container liefen
`./gradlew --no-daemon test` und die Wiederholung mit `--rerun-tasks`
mit gleichen Abdeckungswerten. Zwei zusätzliche Läufe mit
`./gradlew --no-daemon clean test` in einer separaten Kopie der Backendquellen
und Verträge bestätigten alle 67 Tests und dieselben Zähler. ArchUnit prüfte
17 Klassen im Paket der Registrierung. Die beiden Health-Tests bestanden nach der Korrektur der
Probegruppen. Die reguläre Suite erreicht die angestrebte Zeilenabdeckung
noch nicht. Insbesondere JDBC-Pfade werden erst im PostgreSQL-Lauf ausgeführt.
