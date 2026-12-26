import { test } from 'node:test';
import assert from 'node:assert/strict';
import { isBackendReady } from './index.js';

test('meldet nur einen erfolgreichen Healthcheck als bereit', async () => {
  let path;
  const ready = await isBackendReady(url => {
    path = url;
    return Response.json({ status: 'UP' });
  });
  assert.equal(path, '/api/health');
  assert.equal(ready, true);
  assert.equal(await isBackendReady(() => Response.json({ status: 'DOWN' })), false);
  assert.equal(await isBackendReady(() => Response.json({ status: 'UP' }, { status: 503 })), false);
});

test('behandelt Netzwerkfehler und ungültige Antworten', async () => {
  assert.equal(await isBackendReady(() => Promise.reject(new Error('offline'))), false);
  assert.equal(await isBackendReady(() => new Response('<html>')), false);
});
