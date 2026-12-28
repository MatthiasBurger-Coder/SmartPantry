# Iteration 8 · Austritt, Entfernung und Auflösung

Geprüft wurden die im Refinement bestätigte Privatkopie bei freiwilligem Austritt und die Entscheidung des Admins über offene Einkäufe. Drei synthetische Konten nutzten denselben Spring-Boot-Dienst mit PostgreSQL 18. Chromium und die installierte Android-App führten die Adminentscheidungen jeweils in einem eigenen Prüfhaushalt aus.

| Kriterium | Soll und beobachtetes Ergebnis |
| --- | --- |
| #82 A1, A2, A4 | Alex erfasst drei Gläser für Lisa. Eines ist abgehakt. Beim Austritt und bei der Entfernung erhält Lisa genau zwei Gläser privat. Der Admin übernimmt den gesamten gemeinsamen Bedarf mit dessen bestehendem Haken. Auch nach Wiederholung bleibt eine einzige Kopie. Ein vorab privat zurückgeholter Eintrag bleibt erhalten. Brot einer anderen Person und Milch für alle werden nicht privat kopiert. Ein Admin kann den eigenen Haushalt nicht regulär verlassen. |
| #82 A3 | Mit derselben Sitzung wird der frühere Haushaltszugriff nach dem Ausscheiden verweigert. Eine neue Einladung ermöglicht den Beitritt in einen anderen Haushalt. Eine verspätete Entfernung über die alte Mitgliedschafts-ID berührt eine neue Mitgliedschaft nicht. |
| #82 A5 | Lisas Einkauf bleibt mit dem abgehakten Glas für den Admin sichtbar. Eine tatsächlich gekaufte Menge von eins lässt zwei Gläser im Haushalt offen. Freigabe mit null lässt drei offen. Jeder Haken im eigenen Einkauf eines anderen Mitglieds bleibt bestehen. Die API weist fremde Prüfversuche ab und übernimmt eine wiederholte identische Kaufentscheidung nur einmal. |
| #83 A1 | Nur der Admin kann die Vorschau bestätigen. Der Integrationstest bereinigt in einer zurückgerollten Transaktion zunächst die unabhängigen Verweise aus Sitzung, Zugangsdaten und E-Mail-Bestätigung. Ein direkter Löschversuch gegen sein Konto scheitert anschließend an der Haushaltsreferenz. Abbruch erhält Haushalt und Konto. Die ausdrückliche Auflösung erhält das Konto und seine Sitzung. Epic #1 besitzt keinen produktiven Kontolöschdialog. |
| #83 A2, A3 | Die Vorschau zeigt je Korb Person, Artikel, Empfänger und abgehakte Menge. Erst nach Eingabe aller gekauften Teilmengen ist die Bestätigung möglich. Nach Abbruch blieben die Haken beider Körbe bestehen. Gekaufte Mengen sind erledigt. Freigegebenes persönliches Brot erschien genau einmal privat bei seiner Empfängerin. Für alle erfasste Milch entfiel. |
| #83 A4, A5 | Auflösung entfernt Haushalt, Mitglieder, Listen, Archiv und Einladungen in einer Transaktion. Private Konten und bereits private Einträge bleiben erhalten. Ein erzwungener Datenbankfehler lässt auch die Körbe und die Hinweise im ursprünglichen Zustand. Nach erfolgreicher Auflösung findet die einkaufende Person den Ausgang ihres Einkaufs in der Glocke. Der Hinweis enthält weder eine Artikelliste noch einen Link. |

## Ausgeführte Prüfungen

Der integrierte Implementierungsstand ist `4c8c745`. Der Gegenlauf
bestand mit 91 JUnit-Fällen und je 74 Fällen auf PostgreSQL 18 in Compose
und Testcontainers. 54 PC-Komponententests, 122 gemeinsame Tests und 79
Android-Komponententests bestanden. Android-Typprüfung und Architekturprüfung
waren erfolgreich.

- **Backend und API-Vertrag.** Die gemeinsamen PostgreSQL-Fälle in `HouseholdWorkflowCases` prüfen die drei Konten, eine zweite Mitgliedschaft, explizite Mengen, Privatnotizen, wiederholte Aufträge, fehlende Rechte, veraltete Vorschau und Rollback. Die HTTP-Prüfung validiert Antworten gegen `contracts/openapi.json`. Gradle `checkPush` und `postgresTest` liefen unter Java 25. Die Konfigurationsprobe zur Kontolöschung erfolgt direkt auf PostgreSQL.
- **PC.** `node scripts/check-household-reviews.mjs <Vite-Port> <Mailpit-Port>` erstellt den Testhaushalt über die API. Chromium entfernt Lisa, bestätigt ihren Einkauf, verwirft den ersten Auflösungsentwurf und entscheidet dann ausdrücklich über beide verbliebenen Körbe. Die API bestätigt danach die privaten Restmengen und die getrennten Hinweise. Der bestehende umfassende Chromium-Lauf in `scripts/check-community.mjs` bestand ebenfalls.
- **Android.** UIAutomator bediente SmartPantry 0.1.3 auf Android 13 (API 33, 720 × 1280). Der Admin entfernte Lisa, bestätigte ihren offenen Einkauf, brach einen Auflösungsentwurf ab und bestätigte im zweiten Entwurf unterschiedliche Mengen. Danach zeigte die Glocke die Entscheidung ohne Sprungziel. Die Test-APK hatte SHA-256 `8e52973e4c6c1b9cfed521ac57b3f6a92d479bd81e24445e92fe52aa370dc5f8`. [Entscheidungen vor der Bestätigung](../e2e/android/iteration-8-aufloesung-korb.png) und [Hinweis nach der Auflösung](../e2e/android/iteration-8-aufloesung-hinweis.png).

Die Geräteprüfung deckt die Online-Bedienung ab. Der geräteübergreifende Offline-Abgleich gehört zur gesonderten Abnahme von #84, #85 und #89.
