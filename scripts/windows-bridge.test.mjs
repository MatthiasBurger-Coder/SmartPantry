import assert from 'node:assert/strict';
import { once } from 'node:events';
import { mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { Socket } from 'node:net';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { duplexPair } from 'node:stream';
import { test } from 'node:test';
import { setTimeout as delay } from 'node:timers/promises';
import { checkHealth, openTunnel, startBridge } from './windows-bridge.mjs';

test('unbekannte Dienste starten keinen Prozess', () => {
  for (const service of ['mobile', 'unknown', 'constructor', '__proto__']) {
    assert.throws(() => startBridge(service), /Unbekannter Dienst/);
  }
});

test('CONNECT leitet Anfrage und Antwort unverändert in beide Richtungen weiter', {
  timeout: 2000
}, async t => {
  const [browser, socket] = duplexPair();
  const [stream, server] = duplexPair();
  t.after(() => {
    for (const end of [browser, socket, stream, server]) end.destroy();
  });
  const request = t.mock.fn(() => stream);
  openTunnel({ request }, socket);
  assert.deepEqual(request.mock.calls.map(call => call.arguments), [
    [{ ':method': 'CONNECT', ':authority': 'localhost' }]
  ]);
  const query = Buffer.from('GET /api/health HTTP/1.1\r\nHost: localhost\r\n\r\n');
  const reply = Buffer.from('HTTP/1.1 200 OK\r\n\r\n{"status":"UP"}');
  const incoming = once(server, 'data');
  browser.write(query);
  assert.deepEqual(await incoming, [query]);
  const outgoing = once(browser, 'data');
  server.write(reply);
  assert.deepEqual(await outgoing, [reply]);
});

test('geschlossene Sessions und synchrone CONNECT-Fehler schließen nur den neuen Socket', t => {
  const log = t.mock.method(console, 'error', () => {});
  for (const state of [{ closed: true }, { destroyed: true }, {}]) {
    const socket = new Socket();
    openTunnel({ ...state, request() { throw new Error('GOAWAY'); } }, socket);
    assert.ok(socket.destroyed);
  }
  assert.equal(log.mock.callCount(), 1);
  assert.match(log.mock.calls[0].arguments.join(' '), /GOAWAY/);
});

test('Healthcheck unterscheidet HTML, HTTP-Fehler und Backend-Status', async () => {
  await checkHealth(Response.json({ status: 'UP' }));
  await assert.rejects(checkHealth(new Response('<html>')), /JSON.*Proxy/);
  await assert.rejects(checkHealth(new Response('', { status: 502 })), /502/);
  await assert.rejects(checkHealth(Response.json({ status: 'DOWN' })), /nicht bereit/);
});

// Linux-Test ohne Windows-Installation oder belegte Entwicklungsports.
test('Kein Neustart nach stop, Portkonflikt oder Signal', {
  skip: process.platform !== 'linux', timeout: 8000
}, async t => {
  const dir = mkdtempSync(join(tmpdir(), 'smartpantry-'));
  const original = process.env.PATH;
  t.after(() => {
    process.env.PATH = original;
    rmSync(dir, { recursive: true, force: true });
  });
  process.env.PATH = dir;
  const stub = (name, body) => writeFileSync(join(dir, name), '#!/bin/sh\n' + body, { mode: 0o700 });
  stub('wslpath', 'echo bridge.mjs');
  const log = t.mock.method(console, 'error', () => {});
  for (const [command, text] of [
    ['exit 1', 'Neuer Versuch'],
    ['exit 2', 'Windows-Port 35173'],
    ['kill -TERM $$', 'Signal SIGTERM']
  ]) {
    stub('node.exe', command);
    const bridge = startBridge('admin');
    t.after(bridge.stop);
    for (let i = 0; i < 100 && !log.mock.calls.some(c => c.arguments[0].includes(text)); i++) {
      await delay(10);
    }
    assert.ok(log.mock.calls.some(c => c.arguments[0].includes(text)));
    if (command === 'exit 1') bridge.stop();
  }
  // LOG-14: Ein fremder Dienst mit gesundem /api/health ist keine Testbrücke.
  const previous = process.env.SMARTPANTRY_ANDROID_TEST_PORT;
  t.after(() => {
    if (previous === undefined) delete process.env.SMARTPANTRY_ANDROID_TEST_PORT;
    else process.env.SMARTPANTRY_ANDROID_TEST_PORT = previous;
  });
  process.env.SMARTPANTRY_ANDROID_TEST_PORT = '65536';
  assert.throws(() => startBridge('android-test'), /Testport/);
  process.env.SMARTPANTRY_ANDROID_TEST_PORT = '38096';
  stub('node.exe', '[ "$3" = 38096 ] && exit 2 || exit 1');
  const android = startBridge('android-test');
  t.after(android.stop);
  assert.equal(android.windowsPort, 38096);
  for (let i = 0; i < 100 && !log.mock.calls.some(c => c.arguments[0].includes('Windows-Port 38096')); i++) {
    await delay(10);
  }
  assert.ok(log.mock.calls.some(c => c.arguments[0].includes('Windows-Port 38096')));
  assert.equal(android.connected, false);
  const count = log.mock.callCount();
  await delay(2150);
  assert.equal(log.mock.callCount(), count);
});
