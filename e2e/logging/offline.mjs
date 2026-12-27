import { expect } from '@playwright/test';
import { adb } from '../android.mjs';
import { checkSafe } from './proxy.mjs';

const app = 'de.smartpantry.mobile';
const db = '/data/data/' + app + '/files/SQLite/telemetry/events.db';

// Nur auf dem reservierten Testemulator mit synthetischen Daten ausführen.
async function sqlite(sql) {
  try {
    return await adb('shell', 'su', '0', 'sqlite3', '-cmd', '".timeout 2000"', db, '"' + sql + '"');
  } catch {
    throw Error('SQLite auf dem Testemulator nicht lesbar oder gesperrt');
  }
}

export async function queue() {
  const data = await sqlite('SELECT data FROM queue WHERE id=1');
  checkSafe(data);
  // Auch freie Seiten und vorhandene Journale (WAL, SHM, Rollback) prüfen.
  const raw = await adb('exec-out', 'su', '0', 'sh', '-c', 'cat ' + db + '*');
  checkSafe(raw);
  if (!raw.startsWith('SQLite format 3')) throw Error('SQLite-Datei fehlt');
  return JSON.parse(data);
}

async function foreground() {
  await adb('shell', 'input', 'keyevent', 'KEYCODE_HOME');
  await expect.poll(async () => (await adb('shell', 'dumpsys', 'activity', 'activities'))
    .split('\n').some(row => row.includes('ResumedActivity') &&
      row.includes('ActivityRecord{') && !row.includes(app))).toBe(true);
  await adb('shell', 'am', 'start', '-W', '-n', app + '/.MainActivity');
}

export async function offlineRecovery(proxy, android) {
  const calls = proxy.calls.length;
  const attempts = proxy.attempts.length;
  const airplane = (...args) => adb('shell', 'cmd', 'connectivity', 'airplane-mode', ...args);
  expect((await airplane()).trim()).toBe('disabled');
  const wifi = (await adb('shell', 'settings', 'get', 'global', 'wifi_on')).trim() === '1';
  try {
    // Der Testproxy bleibt über ADB-Loopback erreichbar. Der Logger sieht kein Netz.
    await airplane('enable');
    await adb('shell', 'svc', 'wifi', 'disable');
    await expect.poll(async () => (await adb('shell', 'dumpsys', 'connectivity'))
      .includes('Active default network: none'), { timeout: 15000 }).toBe(true);
    proxy.failOnce('hold');
    await android.retry();
    await android.status('Server nicht verfügbar');
    const before = await queue();
    expect(before.length).toBe(1);
    const { event } = before[0];
    const id = proxy.calls[calls].id;
    expect(event.correlationId === id && event.eventCode === 'API_FAILURE').toBe(true);
    // Ein bereits abgelaufener Eintrag kann noch vor dem Stopp bereinigt werden.
    // Die Gerätezeit entscheidet, auch wenn der Runner eine andere Uhr hat.
    const now = async () => Number(await sqlite("SELECT strftime('%s','now') * 1000"));
    const expiresAt = await now() + 10000;
    const insertedAt = expiresAt - 86400000;
    const expiring = { ...before[0], insertedAt, event: {
      ...event, eventId: crypto.randomUUID(), timestamp: new Date(insertedAt).toISOString()
    } };
    const hex = Buffer.from(JSON.stringify(expiring) + ']').toString('hex');
    await sqlite("UPDATE queue SET data=substr(data,1,length(data)-1)||','||CAST(X'" + hex + "' AS TEXT) WHERE id=1");
    await adb('shell', 'am', 'force-stop', app);
    const staged = await queue();
    expect(staged.length === 2 && staged[0].event.eventId === event.eventId &&
      staged[1].event.eventId === expiring.event.eventId).toBe(true);
    expect(await now()).toBeLessThan(expiresAt);
    await expect.poll(now, { timeout: 20000 }).toBeGreaterThanOrEqual(expiresAt);
    expect((await queue()).length).toBe(2);
    await android.coldStart();
    await android.status('Server bereit');
    for (let i = 0; i < 2; i++) {
      await foreground();
      await android.status('Server bereit');
    }
    const saved = await queue();
    expect(saved.length === 1 && saved[0].event.eventId === event.eventId).toBe(true);
    expect(proxy.attempts.length).toBe(attempts);
    await airplane('disable');
    if (wifi) await adb('shell', 'svc', 'wifi', 'enable');
    await expect.poll(() => proxy.attempts[attempts]?.accepted, { timeout: 30000 }).toBe(true);
    expect(proxy.attempts[attempts].eventId === event.eventId).toBe(true);
    const held = await queue();
    expect(held.length === 1 && held[0].event.eventId === event.eventId).toBe(true);
    proxy.acknowledge();
    await expect.poll(async () => (await queue()).length).toBe(0);
    expect(proxy.attempts.length).toBe(attempts + 1);
    expect(proxy.calls.slice(calls).map(c => c.inject)).toEqual([true, false]);
    return { source: 'MOBILE', id, delivered: true };
  } finally {
    await airplane('disable');
    if (wifi) await adb('shell', 'svc', 'wifi', 'enable');
  }
}
