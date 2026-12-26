# Arbeitsstand Logging

Dieser Branch sichert den lokalen Entwurf für Spring Boot und die
React-Administration auf Basis von `36b913f`. Die Android-App und der
Registrierungsport entsprechen dem Sprintstand. Die alte mobile Web-App
und der IndexedDB-Puffer sind entfallen. Die Request-Kennung im Backend
kommt aus dem vorhandenen CorrelationFilter.

Der Entwurf ist **nicht zur Integration freigegeben**. Der Transport und
der Controller verwenden noch das frühere Array-Format, frühere Codes
und andere Grenzen. Vor der Übernahme müssen Sender und Empfänger an den
[Vertrag v1](../contracts/README.md) angepasst und gemeinsam gegen die
Beispiele getestet werden. Die Schema-Tests im Hauptprojekt prüfen die
Beispiele unabhängig von diesem Controller.

`npm run test:logging` prüft die Typen sowie zwei Fälle am Speicherpuffer.
Ein erneuter Versand behält die Kennung. Freitext und Einträge aus fremden
Quellen werden verworfen. `npm run verify` umfasst außerdem Importgrenzen,
Anwendungsbuilds und die regulären Backendtests. Ein Ende-zu-Ende-Nachweis
für die Telemetrie steht aus.
