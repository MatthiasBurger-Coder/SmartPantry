import { createServer } from 'node:http';
import { execFileSync } from 'node:child_process';
import { text } from 'node:stream/consumers';
import { expect } from '@playwright/test';

const backend = 'http://127.0.0.1:28083';
const markers = ['password', 'token', 'address', 'receipt'].map(name => name + '-' + crypto.randomUUID());

// Auch im Fehlerfall darf der Bericht keine Payload oder Rohdiagnose enthalten.
export function checkSafe(content) {
  if (markers.some(marker => content.includes(marker))) throw Error('Synthetischer Marker im Ausgabekanal');
}

export function loggingProxy({ exportEnabled = true } = {}) {
  function compose(...args) {
    const env = { ...process.env, TEST_OTLP: exportEnabled ? '1' : '' };
    return execFileSync('docker', ['compose', '-p', 'smartpantry-logging',
      '-f', 'compose.e2e.yaml', '-f', 'e2e/logging/compose.yaml', ...args],
      { env, encoding: 'utf8', maxBuffer: 8 * 1024 * 1024 });
  }

  const calls = [];
  const attempts = [];
  let failed = false;
  let mode = 'pass';
  let release;
  let failNext = false;

  async function route(req, res) {
    const headers = {};
    if (req.url === '/api/health') {
      const id = req.headers['x-correlation-id'];
      const inject = failNext && !!id;
      if (id) {
        headers['x-correlation-id'] = id;
        calls.push({ id, inject });
        failNext = false;
      }
      if (inject) headers['x-synthetic-markers'] = markers.join(' ');
      const response = await fetch(backend + (inject ? '/fixture/failure' : req.url), { headers });
      if (inject && response.status !== 500) throw Error();
      const body = await response.text();
      checkSafe(body);
      if (id && !inject) {
        if (response.status !== 200 || JSON.parse(body).status !== 'UP') throw Error();
        if (calls.some(call => call.baseline && call.baseline !== body)) throw Error();
        calls.find(call => call.id === id).baseline = body;
      }
      res.writeHead(response.status, {
        'content-type': 'application/json',
        'x-correlation-id': response.headers.get('x-correlation-id')
      });
      // Auch das vom Client empfangene Fehlerobjekt enthält die vier Testwerte.
      return res.end(inject ? JSON.stringify({ detail: markers }) : body);
    }
    if (req.url !== '/api/telemetry/logs' || req.method !== 'POST') throw Error();
    const body = await text(req);
    checkSafe(JSON.stringify(req.headers) + body);
    const events = JSON.parse(body).events;
    if (events.length !== 1 || events[0].eventCode !== 'API_FAILURE') throw Error();
    const attempt = { ...events[0], body, at: Date.now() };
    attempts.push(attempt);
    if (mode === 'timeout') return;
    if (mode === '503') return res.writeHead(503).end();
    const response = await fetch(backend + req.url, {
      method: 'POST', headers: { 'content-type': 'application/json' }, body
    });
    if (response.status !== 204) throw Error();
    attempt.accepted = true;
    if (mode === 'lost') {
      mode = 'pass';
      // Ein abgebrochener TCP-Socket kann von OkHttp transparent wiederholt werden.
      // Die verlorene Antwort bleibt deshalb bis zum Client-Timeout offen.
      return;
    }
    if (mode === 'hold') await new Promise(resolve => { release = resolve; });
    attempt.replied = true;
    res.writeHead(204).end();
  }

  const server = createServer((req, res) => {
    route(req, res).catch(() => {
      failed = true;
      res.writeHead(502).end();
    });
  });
  return {
    calls, attempts,
    failOnce(nextMode) { failNext = true; mode = nextMode; },
    acknowledge() {
      if (!release) throw Error('Keine Bestätigung zurückgehalten');
      release();
    },
    async start() {
      compose('up', '-d', 'backend');
      await expect.poll(async () => {
        if (!compose('ps', '--status', 'running', '-q', 'backend').trim()) {
          throw Error('Test-Backend vor Bereitschaft beendet');
        }
        try {
          return (await fetch(backend + '/api/health', { signal: AbortSignal.timeout(2000) })).ok;
        } catch { return false; }
      }, { timeout: 600_000, message: 'Spring Boot mit Test-Controller' }).toBe(true);
      await new Promise((resolve, reject) => {
        server.once('error', reject);
        server.listen(28081, '127.0.0.1', resolve);
      });
    },
    stop() {
      release?.();
      server.close();
      server.closeAllConnections();
      compose('down');
    },
    async verify(pairs) {
      expect(failed, 'Fehler im Testproxy').toBe(false);
      expect(new Set(calls.map(c => c.id)).size).toBe(calls.length);
      expect(calls.filter(c => c.inject)).toHaveLength(pairs.length);
      const count = pairs.length + pairs.filter(p => p.delivered).length;
      await expect.poll(async () => {
        const payloads = await (await fetch(backend + '/fixture/export')).json();
        checkSafe(JSON.stringify(payloads));
        return payloads.length;
      }).toBe(exportEnabled ? count : 0);
      const payloads = await (await fetch(backend + '/fixture/export')).json();
      checkSafe(JSON.stringify(payloads));
      const exported = payloads.map(body => JSON.parse(JSON.parse(body)
        .resourceLogs[0].scopeLogs[0].logRecords[0].body.stringValue));
      const logs = compose('exec', '-T', 'backend', 'cat', '/capture/stdout');
      checkSafe(logs);
      const stdout = logs.split('\n').filter(line => line.startsWith('{')).map(line => JSON.parse(line));
      expect(stdout.length).toBe(count);
      if (exportEnabled) expect(JSON.stringify(stdout) === JSON.stringify(exported)).toBe(true);
      else expect(exported.length).toBe(0);
      for (const { id, source, delivered } of pairs) {
        const records = stdout.filter(row => row.correlationId === id);
        expect(records.length).toBe(delivered ? 2 : 1);
        expect(records[0].source).toBe('BACKEND');
        expect(records[0].eventCode).toBe('REQUEST_FAILED');
        if (delivered) {
          expect(records[1].source).toBe(source);
          expect(records[1].trusted).toBe(false);
          expect(records[1].eventCode).toBe('API_FAILURE');
          expect(records[1].eventId === attempts.find(a => a.correlationId === id)?.eventId).toBe(true);
        }
      }
    }
  };
}
