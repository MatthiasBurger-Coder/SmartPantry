# HTTP-Vertrag v1

[OpenAPI](openapi.json) ist die gemeinsame Quelle. Spring Boot stellt den
öffentlichen Healthcheck bereit. Die Actuator-Discovery unter `/api` ist
keine Client-Operation. Der Telemetrieeingang ist mit `x-planned` markiert
und folgt in #9. Für die Registrierung gibt es noch keine HTTP-Operation (#5).

Änderungen an Pfaden, Statuscodes, Beispielen und Schemata zusammen einreichen.
Bei inkompatiblen Änderungen eine neue Hauptversion planen und zuerst die
Auswirkungen auf beide Clients und Spring Boot klären. Die [Fallliste](cases.json)
variiert die beiden Beispiele derselben Datei. `npm run test:shared` prüft
Verweise, Beispiele und Gegenproben. Ein ungültiger Verweis bricht den Lauf
mit dem Namen des fehlenden Ziels ab. `npm run verify` führt zusätzlich
[ContractTest](../apps/backend/src/test/java/de/smartpantry/ContractTest.java) aus.

## Telemetrie

Ereignisse ausschließlich aus erlaubten technischen Feldern aufbauen.
Unzulässige Ereignisse vor dem Puffern verwerfen. Keine Fehlermeldungen,
Stacks, Inhalte, URLs, Geräte- oder Personenkennungen übertragen. Serverseitig
eigene Ereignisse als BACKEND und angenommene Clientdaten als nicht vertrauenswürdig
kennzeichnen. Kein Echo der Eingabe. Vorgaben für die konfigurierbaren Grenzen
sind 1 bis 20 Ereignisse, 65.536 UTF-8-Bytes und 30 Batches in 60 Sekunden
je anonymer Quell-IP. Der Eingang benötigt weder Anmeldung noch Registrierungsschlüssel.

Für jeden fachlichen HTTP-Aufruf eine neue UUIDv4 in `X-Correlation-ID` senden.
Der Server übernimmt einen einzelnen gültigen Wert und ersetzt andere Eingaben.
Der Client bevorzugt die gültige Antwortkennung und behält sonst die Anfragekennung.
Beim Bündeln und bei Wiederholungen bleiben Ereignis- und Korrelations-ID erhalten.
Die lokale Einfügezeit, Zahl der Versuche und Wartefrist bleiben beim Gerät.
HTTP 204 umfasst bereits bekannte Ereignisse. Eine ungültige Eingabe verwirft
den gesamten Batch. Für 429 gilt `Retry-After` in Sekunden.
