# QA-34-2 – Agentenreview des Tastaturfokus in der Administration

**Urteil am 27.12.2026** – Die Sichtprüfung der vier Webfälle ist bestanden.
Ein von der UI-Umsetzung unabhängiger KI-Agent hat alle acht Originalbilder
einzeln gesichtet und mit dem Quelltext und den Playwright-Fällen abgeglichen.

Die [geprüfte UI](../../apps/admin/src/Administration.jsx) stammt aus
`da72252ebfc5888b1b28eba30b4fcd61cb57677f`. Die Bilder sind in
`3d896d60c0ab93c29eeede8c48f322685b0f43fa` abgelegt. Zwischen beiden Commits
sind Administration, Designsystem und [UI-Test](../../e2e/ui.spec.mjs)
unverändert. Der [Laufbericht](../qa-ui.md) ordnet die Aufnahmen Chromium
unter Linux mit synthetischen Antworten zu.

| Design und Taste | Nach Tab bei „Server nicht verfügbar“ | Nach Aktivierung bei „Server bereit“ |
| --- | --- | --- |
| Hell, Enter | [Grüne Kontur mit weißem Zwischenraum](light-Enter-vorher.png) | [Vollständig sichtbar an derselben Stelle](light-Enter-nachher.png) |
| Hell, Leertaste | [Grüne Kontur klar von der Schaltfläche getrennt](light-Space-vorher.png) | [Gleiches Ziel mit geschlossenem Rahmen](light-Space-nachher.png) |
| Dunkel, Enter | [Hellgrüne Kontur mit dunklem Zwischenraum](dark-Enter-vorher.png) | [Rahmen an allen vier Seiten sichtbar](dark-Enter-nachher.png) |
| Dunkel, Leertaste | [Hellgrüne Kontur hebt sich von der Karte ab](dark-Space-vorher.png) | [Gleiches Ziel und unveränderte Kontur](dark-Space-nachher.png) |

**Reihenfolge.** Auf Überschrift und Status folgt als einziges Tabziel
„Erneut prüfen“. Einmal Tab erreicht die Schaltfläche. Während der Anfrage
ist sie deaktiviert. Hat der Browser dabei den Fokus auf den Dokumentkörper
verlegt, setzt die Komponente ihn nach der Antwort auf die Schaltfläche
zurück. Ein anderes inzwischen gewähltes Ziel behält Vorrang. Die kürzere
Erfolgsmeldung links verschiebt die Aktion rechts in keinem der vier Fälle.

**Grenzen.** Die Aufnahmen je Design und Zustand sind für beide Tasten
bytegleich. Die Zuordnung zu den einzelnen Tastendrücken und die Zahl der
Anfragen ergeben sich aus den getrennten Playwright-Fällen und dem
Laufbericht. Die Bilder belegen den Zustand vor und nach der Aktion. Der
Zwischenzustand war kein Gegenstand dieser Sichtprüfung. Es gab keinen
erneuten Browserlauf. Das Urteil gilt für die genannte Webrevision.
Android mit TalkBack, eine menschliche Abnahme und die Freigabe eines
späteren Releases sind davon unabhängig.
