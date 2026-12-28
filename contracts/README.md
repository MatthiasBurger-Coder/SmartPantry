# HTTP-Vertrag v1

[OpenAPI](openapi.json) ist die gemeinsame Quelle. Spring Boot stellt den
öffentlichen Healthcheck bereit. Die Actuator-Discovery unter `/api` ist
keine Client-Operation. Die [HTTP-Adapter](../apps/backend/src/main/java/de/smartpantry/http)
stellen zusätzlich Registrierung, Bedingungen, Bestätigung, Sitzung, Profil, Haushalt, private Einkaufsliste und Telemetrie bereit.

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

## Registrierung

Für `POST /api/v1/users` genau einen zufälligen UUIDv4-Wert als
`Idempotency-Key` mitsenden. Der bisherige Client erzeugt mit
`registrationIntent(request, nextId)` eine Funktion pro Absicht. Bei einem
Verbindungsabbruch dieselbe Funktion mit den identischen Eingaben aufrufen.
Android übergibt den konfigurierten Transport und `randomUUID` aus Expo.
Das Passwort wird für eine spätere Sitzung nicht gespeichert.

Die Antwort 201 enthält ausschließlich `{"id":"…"}`. Innerhalb von 24 Stunden
ab Erfolg liefert dieselbe Absicht dieselbe UUID. Ein laufender Versuch
ergibt 409 mit `IDEMPOTENCY_IN_PROGRESS`, geänderte Werte ergeben 422.
Bei abgelaufenem oder anderem Schlüssel gilt die normale E-Mail-Prüfung
mit 409 und `EMAIL_CONFLICT`. 400 meldet ungültige Eingaben, 413 mehr als
65.536 Bytes, 415 ein ungeeignetes Format und 503 fehlende Voraussetzungen.
Die UUID gewährt keinen Zugriff. Die [Betriebsanleitung](../README.md)
beschreibt die Rotation des Geheimnisses.

## Haushalt und persönliche Einkaufsliste

Für beide Ressourcen bestimmt die bestehende Web- oder Android-Sitzung das Konto.
Der PC sendet beim Schreiben den zugelassenen Origin und `X-Client: web`.
Android verwendet ein Bearer-Token. Die Antworten sind mit `Cache-Control: no-store`
gekennzeichnet. Bei Erfolg liefert der Server die verbleibende Sitzungszeit.

- `GET /api/v1/me/household` ergibt 204 ohne Mitgliedschaft oder 200 mit
  `id`, `name` und `role`. Lesen gründet keinen Haushalt.
- `POST /api/v1/me/household` mit `{"name":"Zuhause"}` und einer UUIDv4
  als `Idempotency-Key` legt Haushalt und Adminmitgliedschaft gemeinsam an.
  201 bestätigt die Gründung, 200 die identische Wiederholung. 409 meldet
  eine bestehende Mitgliedschaft oder einen für andere Angaben verwendeten Schlüssel.
- `GET /api/v1/me/shopping-list/items` gibt ein Array der eigenen privaten
  Einträge zurück, auch ohne Haushalt. `POST` erwartet Artikelname, positive
  Menge und Einheit. `privateNote` ist optional. Ein Beispiel steht in OpenAPI.
  Beide Clients senden je Erstellabsicht einen eigenen `Idempotency-Key`.
  Bei Antwortverlust verwenden sie denselben Schlüssel mit denselben Werten
  erneut. Zwei bewusst getrennte Eingaben mit neuen Schlüsseln bleiben erhalten.

Admins können unter `/api/v1/me/household/invitations` offene Einladungen
abrufen und für eine E-Mail-Adresse einen Link anlegen. Der Link wird bei
der Erstantwort ausgegeben und gilt 24 Stunden ab Erstellung. Im
Wiederholungsfall liefert die API die Metadaten der offenen Einladung. Ist
die Erstantwort verloren gegangen, kann der Admin die einzelne Einladung
per DELETE widerrufen und einen neuen Link erstellen. Die Annahme durch
den Empfänger ist für #77 vorgesehen.

## Eigenes Profil

`GET /api/v1/me/profile` liefert die Angaben des angemeldeten Kontos.
`PATCH` übernimmt nur übergebene Felder und antwortet mit dem gespeicherten
Profil. Beide Operationen verwenden dieselbe Sitzung wie unten beschrieben.
Der Webclient benötigt für PATCH einen zugelassenen Origin und `X-Client: web`.
Das HttpOnly-Cookie gilt für `/api/v1`. Bei An- und Abmeldung entfernt der
Server zusätzlich das bisherige Cookie für `/api/v1/session`.

`{"phoneNumber":null}` löscht nur die Telefonnummer. Dasselbe gilt für
`firstName` und `lastName`. Eine Anschrift ersetzt immer das ganze Objekt,
einschließlich des optionalen Adresszusatzes. `{"address":null}` entfernt sie.
Fehlt zum Beispiel der Ort, bleibt das gesamte Profil unverändert. Die Antwort
400 nennt `address.city` in `fields`. Unbekannte oder gesperrte Eigenschaften
wie `email` führen zu 400 ohne Echo. Die Sitzung bestimmt das Konto.

## Konto und Sitzung

Der [gemeinsame Kontoclient](../packages/api/account.js) lädt vor dem Absenden
`GET /api/v1/terms` und übergibt die angezeigte Version als `Terms-Version`.
Bei einer neuen Anfrage führt eine abweichende Version zu 409 mit
`TERMS_CHANGED`. Der Client verwirft die Zustimmung. Ein bereits verbuchter,
identischer Versuch liefert zuerst das gespeicherte Ergebnis. Ohne den Header
bleibt der bisherige Aufruf möglich. Der Client erzeugt nach jeder Änderung
oder nach 24 Stunden einen neuen Schlüssel.

`POST /api/v1/email-verifications` erwartet E-Mail und Code als Zeichenketten.
Ein führendes Nullzeichen im achtstelligen Code bleibt erhalten. Bei Erfolg
liefert der Dienst 204 ohne Sitzung. `POST /api/v1/email-verifications/resend`
nimmt ausschließlich die E-Mail-Adresse an. Innerhalb der Limits ist die Antwort
unabhängig vom Kontostatus 202. Bei 429 die Wartezeit in `Retry-After` beachten.

Für `/api/v1/session` verwendet der Webclient ein HttpOnly-Cookie mit SameSite
Strict. POST und DELETE verlangen einen zugelassenen Origin und `X-Client: web`.
Android meldet sich mit `X-Client: android` ohne Cookies oder Origin an und
verwendet das zurückgegebene Token als Bearer für GET und DELETE. Ein GET
liefert nur ID und Anzeigename. DELETE widerruft nur die vorgelegte Sitzung.
Der Server prüft den Kontostatus bei jeder Abfrage und setzt `Cache-Control: no-store`.

Bei 200 auf Anmeldung, Sitzungsprüfung und Profilzugriff enthält
`X-Session-Remaining-Ms` die Restzeit bis zur früheren der beiden Grenzen
für Inaktivität und Gesamtdauer. Die Clients rechnen ab dem Versand der
Anfrage. Dadurch kann die lokale Sperre um die Laufzeit der Anfrage früher
greifen. Ältere Server ohne diesen Header erlauben nur die lokale
Standardfrist von 30 Minuten. Für die absolute Grenze muss das Backend
zusammen mit den Clients aktualisiert werden.

Für die Limits gelten `smartpantry.limit.<aktion>.seconds`, `.email` und
`.source` mit den Aktionen `verify`, `resend` und `login`. Vorgaben sind
60 Sekunden, fünf Anfragen pro Adresse und zwanzig pro Quelle. Bei der
Anmeldung zählen Fehlversuche. Die Quelle ist die direkte Adresse der
HTTP-Verbindung. Bei vorgeschaltetem Proxy teilen sich dessen Nutzer das
Quellenlimit. Das Deployment muss dies bei der Konfiguration berücksichtigen.

## Haushalte, Einladungen und Listen

Die aktuelle Sitzung bestimmt die handelnde Person. Über
`GET /api/v1/me/household` ermitteln die Clients den eigenen Haushalt. Eine
fehlende Mitgliedschaft ergibt 204. Die Haushalts-ID in einer Listenroute
ersetzt keine Mitgliedschaftsprüfung. Private Notizen erscheinen ausschließlich
in der persönlichen Liste.

Die Einladungsverwaltung gibt das Linkgeheimnis bei der ersten Erstellung oder
Ersetzung einmalig als Fragment von `/invite` zurück. Die Weboberfläche bietet
die Übergabe an `smartpantry://invite` an. Mit `EXPO_PUBLIC_WEB_URL` kann die
Android-App eine gemeinsame Webadresse für den nativen Teilendialog verwenden.
Vorschau und Beitritt senden das Fragment im JSON-Anfragekörper. Ein Beitritt
braucht eine ausdrückliche Bestätigung.

Ein Einkauf reserviert Teilmengen anhand der ID des einzelnen Bedarfs.
Änderungen an einem Korb können seine Version mitführen. Beim Abschluss sendet
der Client die geprüfte Version und die tatsächlich gekauften Mengen. Nach
einer verlorenen Antwort kann er denselben Abschluss wiederholen. Status 409
mit `QUANTITY_UNAVAILABLE` oder `TRIP_CHANGED` veranlasst die Clients, offene
Einkäufe und Anteile neu zu laden. [OpenAPI-Vertrag](openapi.json)
