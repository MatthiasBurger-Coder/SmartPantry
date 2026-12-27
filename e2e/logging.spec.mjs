import { test, expect } from '@playwright/test';
import { androidProbe } from './android.mjs';
import { loggingProxy, checkSafe } from './logging/proxy.mjs';
import { offlineRecovery, queue } from './logging/offline.mjs';

// Keine Payloads, Screenshots oder URLs aus einem Fehler in den Bericht aufnehmen.
test.use({ trace: 'off', video: 'off', screenshot: 'off' });

async function browserProbe(page) {
  await page.goto('/diagnose');
  const status = page.getByRole('status');
  await expect(status).toHaveText('Server bereit');
  // Das geladene Vite-Modul wiederverwenden. Der Produktcode erhält keinen Testzugang.
  await page.evaluate(async () => {
    const module = performance.getEntriesByType('resource')
      .find(entry => new URL(entry.name).pathname.endsWith('/logging/admin.ts'));
    const { MemoryLogBuffer } = await import(module.name);
    const original = MemoryLogBuffer.prototype.transact;
    MemoryLogBuffer.prototype.transact = async function (change) {
      const result = await original.call(this, change);
      window.pending = JSON.stringify(this.rows);
      return result;
    };
  });
  return {
    retry: () => page.getByRole('button', { name: 'Erneut prüfen' }).click(),
    status: expected => expect(status).toHaveText(expected),
    queue: async () => {
      const data = await page.evaluate(() => window.pending);
      checkSafe(data);
      return JSON.parse(data);
    }
  };
}

async function exercise(proxy, client, source, mode) {
  const calls = proxy.calls.length;
  const attempts = proxy.attempts.length;
  proxy.failOnce(mode);
  await client.retry();
  await client.status('Server nicht verfügbar');
  expect(proxy.calls.length).toBe(calls + 1);
  const { id } = proxy.calls[calls];
  const pending = await client.queue();
  expect(pending.length).toBe(1);
  const { event } = pending[0];
  expect(event.eventCode === 'API_FAILURE' && event.source === source && event.correlationId === id).toBe(true);
  await expect.poll(() => proxy.attempts.length, { timeout: 15000 }).toBeGreaterThan(attempts);
  const delivered = mode === 'lost';
  if (!delivered) {
    await client.retry();
    await client.status('Server bereit');
  }
  await expect.poll(async () => (await client.queue()).length, { timeout: 45000 }).toBe(0);
  const transmissions = proxy.attempts.slice(attempts);
  expect(transmissions.length).toBe(delivered ? 2 : 4);
  expect(transmissions.every(a => a.body === transmissions[0].body &&
    a.eventId === event.eventId && a.correlationId === id && a.source === source)).toBe(true);
  for (let i = 1; i < transmissions.length; i++) {
    const timeout = mode === '503' ? 0 : 5000;
    expect(transmissions[i].at - transmissions[i - 1].at).toBeGreaterThanOrEqual(timeout + 1000 * 2 ** (i - 1) - 300);
  }
  expect(transmissions.filter(a => a.accepted).length).toBe(delivered ? 2 : 0);
  expect(transmissions.filter(a => a.replied).length).toBe(delivered ? 1 : 0);
  expect(proxy.calls.length).toBe(calls + (delivered ? 1 : 2));
  return { source, id, delivered };
}

test('LOG-14 · Ohne Export bleibt das Ereignispaar ausschließlich in stdout', async ({ page }) => {
  const proxy = loggingProxy({ exportEnabled: false });
  try {
    await proxy.start();
    const browser = await browserProbe(page);
    // Nach dem ersten, verlorenen 204 verstreicht die gesamte Frist bis zum Retry.
    const pair = await exercise(proxy, browser, 'ADMIN', 'lost');
    await proxy.verify([pair]);
  } finally {
    proxy.stop();
  }
});

test('LOG-14 · Korrelation, verlorene Bestätigung und begrenzte Zustellung', async ({ page }) => {
  const proxy = loggingProxy();
  const android = process.env.SMARTPANTRY_ANDROID_E2E === '1' ? androidProbe() : null;
  const pairs = [];
  try {
    await proxy.start();
    const browser = android && process.env.ANDROID_LOGGING_ONLY === 'true' ? null : await browserProbe(page);
    for (const [source, client] of [['MOBILE', android], ['ADMIN', browser]]) {
      if (!client) continue;
      if (client === android) {
        android.queue = queue;
        await android.start();
        await android.status('Server bereit');
        expect((await android.queue()).length).toBe(0);
      }
      for (const mode of ['lost', '503', 'timeout']) {
        await test.step(source + ' · ' + mode, async () => {
          pairs.push(await exercise(proxy, client, source, mode));
        });
      }
      if (client === android) {
        await test.step('MOBILE · Offline-Neustart und zwei Vordergrundwechsel', async () => {
          pairs.push(await offlineRecovery(proxy, android));
        });
      }
      await proxy.verify(pairs);
    }
  } finally {
    try { await android?.stop(); } finally { proxy.stop(); }
  }
});
