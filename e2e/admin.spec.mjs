import { execFileSync } from 'node:child_process';
import { androidProbe } from './android.mjs';
import { test, expect } from '@playwright/test';

function compose(...args) {
  execFileSync('docker', ['compose', '-f', 'compose.e2e.yaml', ...args], { stdio: 'inherit' });
}

async function startBackend() {
  compose('up', '-d', 'backend');
  await expect.poll(async () => {
    try {
      return (await fetch('http://127.0.0.1:28081/api/health', { signal: AbortSignal.timeout(2000) })).ok;
    } catch { return false; }
  }, { timeout: 600_000, message: 'Spring Boot im isolierten Testprojekt' }).toBe(true);
}

test.afterAll(() => compose('down'));

const clients = process.env.SMARTPANTRY_ANDROID_E2E === '1' ? 'Administration und Android' : 'Administration';
test(`${clients} @smoke – Ausfall und manuelle Wiederholung`, async ({ page }, info) => {
  const android = process.env.SMARTPANTRY_ANDROID_E2E === '1' ? androidProbe() : null;
  const trace = [];
  page.on('response', r => {
    if (new URL(r.url()).pathname === '/api/health') trace.push(['admin', '/api/health', r.status()]);
  });
  const status = page.getByRole('status');
  const retry = page.getByRole('button', { name: 'Erneut prüfen' });
  try {
    await startBackend();
    await page.goto('/diagnose');
    await android?.start();
    await expect(status).toHaveText('Server bereit');
    await android?.status('Server bereit');
    compose('stop', 'backend');
    await retry.click();
    await android?.retry();
    await expect(status).toHaveText('Server nicht verfügbar', { timeout: 8000 });
    await android?.status('Server nicht verfügbar');
    await startBackend();
    await retry.click();
    await android?.retry();
    await expect(status).toHaveText('Server bereit');
    await android?.status('Server bereit');
    expect(trace.map(entry => entry[2])).toEqual([200, expect.any(Number), 200]);
    expect(trace[1][2]).toBeGreaterThanOrEqual(500);
    if (android) {
      await test.step('M5.2 – nur Android verliert den Zugang zum laufenden Backend', async () => {
        await android.disconnect();
        // Neuer Prozess verhindert die Wiederverwendung einer offenen HTTP-Verbindung.
        await android.coldStart();
        await android.status('Server nicht verfügbar');
        await retry.click();
        await expect(status).toHaveText('Server bereit');
        expect(trace.map(entry => entry[2]).slice(3)).toEqual([200]);
        await android.connect();
        await android.retry();
        await android.status('Server bereit');
        await expect(status).toHaveText('Server bereit');
      });
    }
  } finally {
    await android?.stop();
    await info.attach('admin-health.json', { body: JSON.stringify(trace), contentType: 'application/json' });
  }
});
