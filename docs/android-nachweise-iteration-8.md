# Android-Fehler, SQLite-Update und Wiederherstellung in Iteration 8

Am 28.12.2026 lief die [manuelle PR-Prüfung](ci.md#manuelle-belege-und-wiederholung)
auf einem frisch angelegten Android-13-Emulator (API 33, Google APIs,
x86_64, Image 10836537). Vor der ersten Installation war das Paket
`de.smartpantry.mobile` im Profil abwesend. Flugmodus war aktiv,
WLAN ausgeschaltet und kein Standardnetz verbunden. Alle Daten waren synthetisch.

## Paketidentität

Zwei Release-APKs mit eingebettetem Hermes-Bundle wurden in Ubuntu mit
Node 24.19.0, JDK 21.0.13.1, Expo Prebuild und
`assembleRelease -PreactNativeArchitectures=x86_64` gebaut. Expo war
für die lokale Testadresse konfiguriert. Automatische Bundle-Updates waren deaktiviert.

| Version | Quellen und Inhalt | SHA-256 der signierten APK |
| --- | --- | --- |
| 0.1.2 (2) | `4c8c74548f295bd6601dea18c135d1600ae9726a`, [synthetische Auslöser](../e2e/logging/RuntimeProbe.tsx.in) als App-Einstieg in der Baukopie | `3bc1b41b4d597bca06cdb8d991311474da7ebeacca5bc22883e6fbda9aa164ab` |
| 0.1.3 (3) | `f9719ed97e2cc9da373ae9d71fcd9e8d2f3d1246`, regulärer App-Einstieg | `41c2f86c4111308cf36e92bf2ffed56e73c0cbbcf61e0fdbf6040b1c7011ba6d` |

`apksigner verify --print-certs` bestätigte bei beiden Paketen dasselbe
Testzertifikat (SHA-256 `fac61745dc0903786fb9ede62a962b399f7348f0bb6f899b8332667591033b9c`).
`aapt dump xmltree` und `aapt2 dump resources` bestätigten in beiden APKs die
Manifestverweise auf `pantry_backup` und `pantry_extraction`. In den drei
kompilierten Zweigen für bisheriges Backup, Cloud-Backup und Gerätetransfer
waren die beiden Dateipfade `SQLite/telemetry` und `SQLite/shopping` sowie
die SharedPreferences-Datei `SecureStore.xml` jeweils ausgeschlossen.

Der Vergleich der beiden Produktstände ergab ausschließlich Änderungen
an der grünen Statusanzeige in `OfflineListScreen.tsx` und `ShoppingTrips.tsx`
und ihrem Komponententest. Unverändert waren Einstieg,
[globale Handler](../apps/mobile/src/runtimeErrors.ts),
[Logger und SQLite-Pfad](../apps/mobile/src/LoggerProvider.tsx),
[Puffer](../apps/mobile/src/SQLiteLogBuffer.ts), [Logger-Paket](../packages/logging),
[Einkaufsdatenbank](../apps/mobile/src/ShoppingCache.ts), [nativer Sitzungsadapter](../apps/mobile/src/Account.tsx),
[Sitzungslogik](../packages/api/account.js), Paket-Lock und
[Manifest-/Backup-Konfiguration](../apps/mobile/app.config.js). Der
Sitzungsadapter verwendet `expo-secure-store` 58.0.4. Dessen Android-Modul
öffnet die privaten SharedPreferences unter dem Namen `SecureStore`.

## Android UI Error

**PASS.** Die Schaltfläche „Exception“ löste im Hermes-Release eine
ungefangene Ausnahme aus. Die [Geräteprüfung](../e2e/logging/runtime.mjs)
fand genau ein zusätzliches `MOBILE/ERROR/UI_ERROR` mit eigener ID und
null Sendeversuchen. Nach dem Kaltstart waren beide gespeicherten
Ereignisse unverändert. Der synthetische Fehlertext fehlte in der
SQLite-Datei und den vorhandenen Journaldateien.

## Android Unhandled Rejection

**PASS.** Die Schaltfläche „Promise“ löste eine unbehandelte
Promise-Ablehnung aus. Die [Geräteprüfung](../e2e/logging/runtime.mjs)
fand genau ein `MOBILE/ERROR/UNHANDLED_REJECTION` mit null Sendeversuchen.
Ein Kaltstart erhielt den Eintrag einschließlich ID und Metadaten.
Der synthetische Fehlertext fehlte in den geprüften SQLite-Dateien.

## SQLite Upgrade

**PASS.** Die [Upgrade-Prüfung](../e2e/logging/storage-upgrade.mjs) las die
beiden echten Fehler aus Build 2, setzte ein bzw. zwei verbrauchte
Versuche und unterschiedliche künftige Fristen und fügte drei synthetische
Einträge hinzu (falsche Quelle, Alter über 24 Stunden, vier Versuche).
Sie las alle fünf vor `adb install -r` zurück. Bei zwei Kaltstarts von
Build 3 blieben die beiden gültigen Einträge einschließlich FIFO-Reihenfolge,
IDs, Zeitstempeln, Versuchszählern und Fristen identisch. Alle drei
ungültigen Einträge fehlten. Die Prüfung kontrollierte auch die installierten
Versionsnummern 2 und 3.

## Backup Exclusion

**PASS.** Der [Wiederherstellungstest](../e2e/logging/storage-restore.mjs)
schaltete auf den lokalen Android-Transport und aktivierte den Backup Manager
im Testprofil. Mit `is_device_transfer=false` sicherte er Build 3 per
`bmgr backupnow`. Die App lag über Home im Hintergrund. Das Paket meldete
`Success`, die Wiederherstellung aus dem lokalen Sicherungssatz
`restoreFinished: 0`. Nach dem Umbenennen der Originalkontrollen kehrten
die erlaubte Datei und die erlaubte Preference mit korrektem Inhalt zurück.
Vor einem erneuten App-Start fehlten das Telemetrieverzeichnis, das
Verzeichnis der Einkaufsdatenbank und die geprüfte `SecureStore.xml`.
Vor der Sicherung waren die echten Laufzeitereignisse mit Retry-Zustand,
ein synthetischer ausstehender Einkauf mit einer Änderung, Nebenfile-Marker
und ein synthetischer Preference-Wert unter diesen drei Pfaden nachgewiesen.

## Transfer Exclusion

**PASS.** Der [Gerätetransfertest](../e2e/logging/storage-restore.mjs)
lief separat mit `is_device_transfer=true`, erneut befüllten Datenbanken
und neuen Kontrollwerten. Das Paket meldete `Success` und der Restore
`restoreFinished: 0`. Beide Kontrollwerte kehrten zurück. Alle drei
geschützten Pfade einschließlich der Testdateien mit den Endungen
`-wal`, `-shm` und `-journal` fehlten vor dem nächsten Start. Der
Ablauf prüfte beide Modi mit dem lokalen Android-Testtransport.
Cloud-Dienste, produktive Anmeldedaten und eine physische Geräteübertragung
lagen außerhalb dieses Versuchs.

## Wiederholung

Auf einem leeren Test-AVD mit Android 13 und `su 0 sqlite3` Flugmodus
aktivieren, WLAN ausschalten und `ANDROID_SERIAL` auf dieses Gerät setzen.
Beide APKs mit demselben Testschlüssel, `EXPO_PUBLIC_LOCAL_TEST=1`,
lokaler API-Adresse und `SMARTPANTRY_BUILD=2` bzw. `3` bauen.
Für Build 2 die Auslöser als `apps/mobile/src/App.tsx` in die Baukopie
einsetzen. Nach Installation von Build 2 im Repository ausführen:

```sh
node e2e/logging/runtime.mjs
node e2e/logging/storage-upgrade.mjs /pfad/zur/signierten-version-3.apk
node e2e/logging/storage-restore.mjs
```
