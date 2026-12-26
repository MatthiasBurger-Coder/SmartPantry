import { expect, test } from 'vitest';
import { statusText } from './status.js';

test.each([[null, 'Prüfe Verbindung …'], [false, 'Server nicht verfügbar'], [true, 'Server bereit']])(
  'zeigt den Verbindungszustand %s', (ready, expected) => expect(statusText(ready)).toBe(expected)
);
