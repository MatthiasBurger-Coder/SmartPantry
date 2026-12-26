import { execFileSync } from 'node:child_process';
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

test('Administration @smoke – Ausfall und manuelle Wiederholung', async ({ page }, info) => {
  const trace = [];
  page.on('response', r => {
    if (new URL(r.url()).pathname === '/api/health') trace.push(['admin', '/api/health', r.status()]);
  });
  const status = page.getByRole('status');
  const retry = page.getByRole('button', { name: 'Erneut prüfen' });
  try {
    await startBackend();
    await page.goto('/');
    await expect(status).toHaveText('Server bereit');
    compose('stop', 'backend');
    await retry.click();
    await expect(status).toHaveText('Server nicht verfügbar', { timeout: 8000 });
    await startBackend();
    await retry.click();
    await expect(status).toHaveText('Server bereit');
    expect(trace.map(entry => entry[2])).toEqual([200, expect.any(Number), 200]);
    expect(trace[1][2]).toBeGreaterThanOrEqual(500);
  } finally {
    await info.attach('admin-health.json', { body: JSON.stringify(trace), contentType: 'application/json' });
  }
});
