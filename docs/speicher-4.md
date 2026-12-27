# Telemetrie nach Update und Wiederherstellung

Am 27.12.2026 wurden die [Testpakete 41 bis 43](abnahme-4.md) von
`d3f05dc` auf zwei isolierten Windows-Emulatoren mit Android 13 x86_64
geprüft. Alle drei Pakete verwenden dieselbe Testsignatur. Die Prüfungen
decken den Speicherteil von [LOG-14-6](https://github.com/MatthiasBurger-Coder/SmartPantry/issues/14)
nach [LOG-12-5 und LOG-12-6](https://github.com/MatthiasBurger-Coder/SmartPantry/issues/12)
ab. Alle Daten waren synthetisch. Die Eingriffe über ADB und SQLite
gehören ausschließlich in ein dafür reserviertes Testprofil.

## Update ohne Datenverlust

Build 41 im frischen Profil installieren. Vor dem Start
`adb shell getprop sys.boot_completed` abwarten, bis der Wert 1 ist.
Ein früher Versuch während des Bootens scheiterte am Paketdienst.
Mit Flugmodus, ausgeschaltetem WLAN und ohne Backend-Weiterleitung
einen Verbindungsfehler auslösen. Die App mit
`adb shell am force-stop de.smartpantry.mobile` schließen.

Mit `adb shell su 0 sqlite3` in der App-Datei
`files/SQLite/telemetry/events.db` das JSON aus
`SELECT data FROM queue WHERE id=1` lesen. Aus dem erzeugten Ereignis
vier gültige Zeilen mit eigenen Ereignis- und Korrelations-IDs,
verschiedenen Einfügezeiten, Versuchszählern 0 bis 3 und Fristen zehn
Minuten nach Einfügen ableiten. Dazwischen drei weitere Zeilen einfügen,
jeweils mit einem Fehler. Als Quelle `WEB`, als Einfügezeit 0 oder als
Versuchszähler 4 setzen. Die sieben Zeilen vor dem Update nachlesen.

Nach jedem vollständigen Schließen das folgende Paket mit `adb install -r`
installieren. Mit `adb shell dumpsys package de.smartpantry.mobile` die
Version prüfen und mit `adb shell am start -W -n de.smartpantry.mobile/.MainActivity`
kalt starten. Die Warteschlange erneut lesen.

| Version | Erwartung und Ergebnis |
| --- | --- |
| 0.1.42 | Fünf Zeilen. Alle vier gültigen Einträge stimmten einschließlich Metadaten und Reihenfolge vollständig überein. Alle drei ungültigen IDs fehlten. Beim Kaltstart kam ein neuer Verbindungsfehler hinzu. |
| 0.1.43 | Sechs Zeilen. Die vier ursprünglichen gültigen Einträge bestanden den erneuten vollständigen Vergleich, alle drei ungültigen IDs fehlten weiterhin. Beim zweiten Kaltstart kam ein weiterer Fehler hinzu. |

## Lokale Sicherung und Geräteübertragung

Für jedes Paket mit `aapt dump xmltree` das Manifest lesen und die IDs
von `fullBackupContent` und `dataExtractionRules` mit
`aapt dump --values resources` auflösen. Bei allen drei APKs enthielten
die kompilierten Regeln für die bisherige Sicherung sowie für
`cloud-backup` und `device-transfer` jeweils den Ausschluss
`domain="file"` und `path="SQLite/telemetry"`.

Der Lauf auf dem Testprofil aus #48 verwendete Build 43. Vor Beginn
den bisherigen Transport, den Aktivierungszustand und den Wert von
`backup_local_transport_parameters` erfassen. Im Flugmodus mit
ausgeschaltetem WLAN den lokalen Transport auswählen und erst dann
den Backup Manager aktivieren.

```bash
adb shell bmgr transport com.android.localtransport/.LocalTransport
adb shell bmgr enable true
adb shell settings put secure backup_local_transport_parameters is_device_transfer=false
```

1. Einen Offline-Fehler erzeugen und die App über Home in den Hintergrund
   schicken. In der Warteschlange Versuchszähler 2 und eine zukünftige
   Frist setzen und nachlesen. Neben der echten Datenbank im
   Telemetrieordner eine Testdatei und synthetische Nebenfiles mit den
   Endungen `-wal`, `-shm` und `-journal` anlegen. Direkt unter `files/`
   eine erlaubte, für den jeweiligen Modus markierte Kontrolldatei anlegen.
2. `adb shell bmgr backupnow de.smartpantry.mobile` ausführen und die
   Kontrolldatei umbenennen. Mit `adb shell bmgr list sets` die lokale
   Sicherung bestimmen. Im Test war der Befehl für die Wiederherstellung
   `adb shell bmgr restore 1 de.smartpantry.mobile`.
3. Vor erneutem App-Start die Kontrolldatei unter ihrem ursprünglichen
   Namen lesen und das Telemetrieverzeichnis prüfen. Den Ablauf mit
   `is_device_transfer=true` und neuer Kontrollmarkierung wiederholen.

Beide Modi bestanden. Die Sicherung meldete Erfolg, die Wiederherstellung
jeweils `restoreFinished: 0`. Der Kontrollinhalt kehrte zurück.
Das gesamte Verzeichnis `files/SQLite/telemetry` fehlte samt Datenbank,
Retry-Zustand und Nebenfiles. Anschließend wurden der Backup Manager
wieder deaktiviert, die Testeinstellung entfernt und der ursprüngliche
Transport sowie die Netzwerkverbindung wiederhergestellt.
Der lokale Android-Testtransport simuliert beide Modi. Ein externer
Cloud-Dienst und ein physisches Zweitgerät wurden nicht verwendet.
