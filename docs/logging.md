# Gemeinsamer Versand von Clientereignissen

Die [lokale Abnahme von Epic #6](logging-6.md) verbindet die Prüfungen
für Chrome, Android und Spring Boot.

[Auftrag #10](https://github.com/MatthiasBurger-Coder/SmartPantry/issues/10)
auf Basis von `3d6ae24`. Bislang gab es nur den [HTTP-Vertrag](../contracts/README.md)
und einen Referenzerzeuger. Den Commit mit dem neuen Paket liefert
`git log -1 --diff-filter=A --format=%H -- packages/logging/index.ts`.

## Einbindung

Der [TypeScript-Kern](../packages/logging/index.ts) exportiert `AppLogger`,
`BufferedLogger`, die Ereignistypen und die Ports für Speicherung und Versand.
`log(level, eventCode, correlationId?)` nimmt keine Fehlerobjekte entgegen.
Der Kern baut jedes Ereignis aus erlaubten Feldern auf und prüft es vor dem
Speichern sowie beim Lesen. Da alle zulässigen JSON-Zeichen ASCII sind,
entspricht die Länge der serialisierten Hülle der Anzahl ihrer UTF-8-Bytes.

- Die [Admin-Factory](../packages/logging/admin.ts) verbindet einen RAM-Puffer
  für 100 Ereignisse mit einem anonymen HTTP-Transport. Sie erhält das
  unverpackte Fetch vor der Instrumentierung der fachlichen Aufrufe.
- Für Android sind `source: 'MOBILE'`, eine Uhr, eine UUIDv4-Quelle, ein
  Transport mit der Backend-Basis und ein Puffer für 500 Einträge vorgesehen.
  Der Puffer muss `transact` in Aufrufreihenfolge atomar ausführen und erst
  nach dem Commit auflösen. Das Array enthält die Einträge in FIFO-Reihenfolge.
  Vor jedem Versand werden Versuch und Wartefrist reserviert. Ein Prozessabbruch
  kann einen Versuch kosten. Antwortfristen und Zähler gehören ausschließlich
  in den lokalen Puffer. Nach 24 Stunden verfällt ein mobiles Ereignis.
- Die Oberfläche meldet Aktivität und Netzstatus über `setState(active, online)`.
  Eine Instanz pro Puffer betreiben und bei endgültigem Abbau `stop()` aufrufen.
  Für den Transport gilt das Abbruchsignal auch bei Zeitüberschreitung.
  Der Logger wiederholt ausschließlich Telemetrie.

## Nachweise vom 27.12.2026

WSL2, Node 24.19.0, Vitest 5.1.2, MSW 2.15.0. Alle 16 Fälle der
[Warteschlange](../packages/logging/tests/queue.spec.ts) und des
[HTTP-Transports](../packages/logging/tests/http.spec.ts) bestanden mit
synthetischen Ereignissen und kontrollierter Zeit. Typprüfung und bestehende
Importprüfung bestanden ebenfalls. V8 erfasste in den beiden Produktivdateien
121 von 121 Zeilen und 119 von 119 Zweigen.

```bash
npm run typecheck -w @smartpantry/logging
npm run test:architecture
npx vitest run packages/logging/tests/ --coverage --coverage.include=packages/logging/index.ts --coverage.include=packages/logging/admin.ts --coverage.reportsDirectory=coverage/logging
```

| Kriterium | Risiko und beobachtetes Ergebnis |
| --- | --- |
| LOG-10-1 | Beide OpenAPI-Beispiele akzeptiert. Ungültige Eingaben verworfen. Nach 101 Einträgen begann der erste Stapel mit ID 2. |
| LOG-10-2 | Leerlauf ohne Anfrage. Nach fünf Sekunden bzw. bei 20 Einträgen genau ein Versand. Bytebudget einschließlich Hülle eingehalten. Neue Einträge blieben nach verspäteter Bestätigung erhalten. |
| LOG-10-3 | MSW erfasste dieselben IDs ohne Anmeldeinformationen bei 0, 6, 8 und 18 Sekunden. Auf Timeout, 503 und 429 mit zehn Sekunden Wartefrist folgte 204. |
| LOG-10-4 | 400 und viermal 503 sperrten keinen Nachfolger. Pufferausfall erzeugte keine zusätzlichen Ereignisse. |
| LOG-10-5 | Offline und bei doppelter Aktivierung keine zusätzlichen Versuche. Nach Neustart mit zwei verbrauchten Versuchen blieben nur Versuch 3 und 4. |
| LOG-10-6 | Nach simuliertem Update blieb der gültige Eintrag samt ID, Alter, Zähler und Frist erhalten. Der abgelaufene Eintrag entfiel vor der Wiederholung. |

Die isolierte Gegenprobe löschte bei 204 den gesamten Puffer. Der Test
„verspätete Bestätigung“ erkannte die fehlende zweite ID. Der unveränderte
Lauf bestand. Neustart und Update wurden durch neue Logger-Instanzen über
einem erhaltenen Testpuffer simuliert. Zum damaligen Ausgangsstand fehlten der reale Eingang (#9), die Kopplung
an UI und App-Lebenszyklus (#11), die Speicherung mit SQLite (#12) und die
durchgängige Abnahme (#14). Den aktuellen Stand beschreibt [Sprint 3](sprint-3.md).
