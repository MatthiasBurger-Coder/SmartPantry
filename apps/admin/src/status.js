export function statusText(ready) {
  if (ready === null) return 'Prüfe Verbindung …';
  return ready ? 'Server bereit' : 'Server nicht verfügbar';
}
