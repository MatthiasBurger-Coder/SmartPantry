# Sprint 7 · Übersicht und Mein Profil (#67)

Ausgangspunkt war `3f78a28` mit der [PC-Übersicht](dashboard-demo.md) aus #68
und #69. Die Android-App öffnet im normalen Kontomodus jetzt dieselbe Übersicht.
Die Beispieldaten bleiben lokal. Nur die bestehende Kontoverwaltung lädt und
ändert das Profil. Wer die Verbindungsdemo startet, sieht weiterhin die Diagnose.

## Abnahmeprotokoll für #70 und #75

Die Ausführung ist auf Unit-Tests mit simulierten Antworten begrenzt.
Alle folgenden Browser-, Geräte- und Systemnachweise sind **offen**.
Die Schließung der Tickets dokumentiert den beauftragten Umfang.
Frühere Ergebnisse zu #68 und #69 gelten für den jeweils dort genannten Stand.

### PC

| Fall | Vorbereiteter Ablauf | Erwartetes Ergebnis |
| --- | --- | --- |
| ACC-1 · HOME-01/02 | [Chromium](../e2e/dashboard-demo.spec.mjs) mit Alex ohne Haushalt, 1347 × 756, Faktor 1, hell. Bild mit Original und Tabellen in [#67](https://github.com/MatthiasBurger-Coder/SmartPantry/issues/67) vergleichen. Danach langen Namen, Tastaturfokus und axe in beiden Designs prüfen. | Vier Karten in einer Reihe, zwei gleich breite Vorschauen, Werte und Symbole wie vorgegeben. Kontoschaltflächen vollständig sichtbar und bedienbar. |
| ACC-2 · HOME-03/04 | Dieselbe Suite mit der Interaktionsliste unten, Seitenleiste statt unterer Navigation, Escape statt Zurück. Anschließend neu laden. | Fokus kehrt zurück, alle Häkchen verschwinden, Summen bleiben gleich. |
| ACC-3 · HOME-05/06 | Bei laufendem Backend, Mailpit und PC-Client über die Standardports mit `node scripts/check-profile.mjs` ein synthetisches Konto erstellen. Milch markieren, Alex in Sam ändern, neu laden und Profil erneut öffnen. Pat verwerfen. Nach Online-Abmeldung im zweiten Tab Zurück und Direktaufruf prüfen. | PATCH 200, danach GET 200 mit Sam, keine Auswahl, kein PATCH beim Abbruch. DELETE 204, danach nur Anmeldung. Den später simulierten Antwortverlust getrennt auswerten. |

### Android

Den normalen Debug-Build gemäß [Android-Anleitung](android.md) mit Demo und
Diagnose ausführen. Für den lokalen Dienst auf demselben Host vor Metro
`EXPO_PUBLIC_API_URL=http://127.0.0.1:28080` setzen und
`adb reverse tcp:28080 tcp:28080` verwenden. Bei Windows-ADB und WSL-Backend
stattdessen `adb reverse tcp:28080 tcp:38080`. Zwei synthetische Konten ohne
Haushalt vorbereiten. Je Lauf Commit, Build, Android- und TalkBack-Version,
Dichte, tatsächliche dp, Schriftfaktor, Design und Abweichungen protokollieren.
Nur bereinigte Screenshots und Anfragemethoden mit Statuscodes aufbewahren.

| C1 · MOB-01/02/06 | Hell | Dunkel | Soll |
| --- | --- | --- | --- |
| 390 × 844 dp, Schrift 100 % | offen | offen | Zwei Spalten, Einkaufsliste und Kassenbons vor Gemeinschaften und Einstellungen |
| 320 × 560 dp, Schrift 150 % | offen | offen | Eine Spalte, gestapelte Aktionen, Texte ohne Überlagerung |

Je Variante vom Kopf bis „Alle Kassenbons“ scrollen. Beide Vorschauen mit
#67 vergleichen. Der letzte Link muss über der festen Navigation erreichbar
sein. Systemleisten freihalten, Ziele ab 48 × 48 dp messen und mit TalkBack
Lesereihenfolge, Namen, Rollen, Zustandsansage und Fokusrückgabe prüfen.

**C2 · MOB-03/04 und ACC-2** — Für jeden Einstieg Ziel, Rückweg, Fokus,
Scrollposition und beobachtete Seiteneffekte einzeln festhalten.

- Einkaufsliste über Kachel, Navigation, „10 weitere Artikel auf der Liste“ und „Zur Einkaufsliste“.
- Kassenbons über Kachel, Navigation und „Alle Kassenbons“.
- Gemeinschaften über Kachel und Navigation. Einstellungen über Kachel und Konto.
  Auf Android zweimal Zurück drücken. Zuerst muss Einstellungen im Menü,
  danach der Avatar fokussiert sein.
- „Übersicht“ führt zum Anfang. Premium bleibt ohne Aktion.
- Bon hochladen, Artikel hinzufügen, Suche per Tastatur, Glocke sowie REWE,
  ALDI Süd, EDEKA und Lidl zeigen jeweils einen schließbaren Hinweis.
- Milch, Brot, Äpfel und Eier einzeln an- und abwählen. Die Summen bleiben
  unverändert. Sitzungskontrollen separat erfassen. Keine Fachanfrage,
  Speicherung, Dateiauswahl, Kamera oder Berechtigungsabfrage zulassen.

**C3 · MOB-05** — Milch markieren und über das Kontomenü Alex als Sam
speichern. PATCH 200 und beide Namen prüfen. App neu starten, Profil erneut
öffnen und GET 200 mit Sam belegen. Alle Häkchen müssen leer sein. Kim mit
Zurück verwerfen, es darf kein PATCH folgen. Offline abmelden, App neu starten
und nach Wiederverbindung DELETE prüfen. Separat die Sitzung im Hintergrund
ablaufen lassen. Nach Abmeldung, Zurück und Wechsel zu Bea dürfen weder
Entwürfe noch Markierungen oder das vorherige Konto erscheinen.

## Lokaler Prüfnachweis

Windows, Node 24.22.1, synthetische Antworten, Stand dieses Branches vor dem
Dokumentationscommit. Der erste Android-Lauf verwendete beim Hintergrundwechsel
einen früher registrierten Listener. Nach Leeren der Aufrufliste vor jedem
betroffenen Test und Ergänzung des Neustartfalls bestand die gesamte Suite.

- PC · `npx vitest run apps/admin/src/DashboardDemo.spec.jsx apps/admin/src/Profile.spec.jsx apps/admin/src/Account.spec.jsx`
  bestand mit 25 Fällen. Die simulierte Sitzung bestätigt den Wechsel von
  der Demo zum Editor, einen PATCH, erneuten Abruf, Abbruch und Abmeldung.
- Android · `npm run test:android` bestand mit 41 Fällen in sieben Dateien.
  Die Tests prüfen unter anderem die Layoutentscheidung für beide Größen,
  alle Einstiege, lokale Auswahl, Zurück, Kontowechsel, 401, verspätete
  Antworten, ausstehende Abmeldung und erneuten Profilabruf nach dem
  erneuten Einhängen der Kontokomponente.
- Keine lokale Ausführung von Typprüfung, Build, Browser-, Geräte- oder
  Systemtests. Insbesondere das native SVG-Modul, tatsächliche Textumbrüche,
  Fokus und dauerhafte Speicherung sind auf dem Gerät noch zu prüfen.
