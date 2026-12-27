// Für die manuelle TalkBack-Prüfung mit einem eigenen Testemulator.
import { createServer } from 'node:http';

let calls = 0;
const server = createServer((request, response) => {
  request.resume();
  if (request.method === 'POST' && request.url === '/api/telemetry/logs') {
    response.writeHead(204).end();
    return;
  }
  if (request.method !== 'GET' || request.url !== '/api/health') {
    response.writeHead(404).end();
    return;
  }
  // Pro Design ein Kaltstart mit Fehler und genau eine manuelle Wiederholung.
  const ready = ++calls % 2 === 0;
  console.log('Statusanfrage', calls, ready ? 'Erfolg nach 4,2 s' : 'Fehler');
  setTimeout(() => {
    response.writeHead(ready ? 200 : 503, { 'content-type': 'application/json' });
    response.end(JSON.stringify({ status: ready ? 'UP' : 'DOWN' }));
  }, ready ? 4200 : 0);
});
server.listen(38104, '127.0.0.1', () => console.log('Testserver für die Fokusprüfung bereit'));
