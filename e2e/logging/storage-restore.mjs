// Löscht und restauriert ausschließlich synthetische App-Daten auf einem reservierten Test-AVD.
import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';
import { mkdtemp, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { setTimeout as sleep } from 'node:timers/promises';
import { adb, androidProbe } from '../android.mjs';
import { queue } from './offline.mjs';

const app = 'de.smartpantry.mobile';
const data = '/data/data/' + app;
const telemetry = data + '/files/SQLite/telemetry';
const shopping = data + '/files/SQLite/shopping';
const prefs = data + '/shared_prefs';
const local = 'com.android.localtransport/.LocalTransport';
const parameter = 'backup_local_transport_parameters';
const shell = async (...args) => (await adb('shell', ...args)).trim();
const admin = (...args) => shell('su', '0', ...args);
const exists = async path => (await admin('sh', '-c', '"if test -e ' + path + '; then echo yes; fi"')) === 'yes';
assert.match(await shell('dumpsys', 'connectivity'), /Active default network: none/);
assert.match(await shell('dumpsys', 'package', app), /versionCode=3\b/);
assert.match(await shell('bmgr', 'enabled'), /disabled/);
const transports = await shell('bmgr', 'list', 'transports');
const prior = transports.match(/\* (\S+)/)?.[1];
assert.ok(prior && transports.includes(local));
assert.equal(await shell('settings', 'get', 'secure', parameter), 'null');
const scratch = await mkdtemp(join(tmpdir(), 'smartpantry-backup-'));
const fixture = join(scratch, 'control.xml');
const remote = '/data/local/tmp/smartpantry-restore-qa.xml';
const valid = (await queue()).slice(0, 2);
assert.ok(valid.length === 2 && valid.every(row => row.attempts > 0),
  'Zwei echte Laufzeitfehler mit Retry-Zustand aus dem Upgrade erwartet');
try {
  await shell('bmgr', 'transport', local);
  assert.ok((await shell('bmgr', 'list', 'transports')).includes('* ' + local));
  await shell('bmgr', 'enable', 'true');
  for (const transfer of [false, true]) {
    const mode = transfer ? 'transfer' : 'backup';
    await shell('settings', 'put', 'secure', parameter, 'is_device_transfer=' + transfer);
    assert.equal(await shell('settings', 'get', 'secure', parameter), 'is_device_transfer=' + transfer);
    await androidProbe().coldStart();
    await sleep(9000);
    await shell('input', 'keyevent', 'KEYCODE_HOME');
    // Nach erfolgreichem Restore legt die App eine frische, leere Queue an.
    // Dieselben synthetisch ausgelösten Ereignisse mit Retry-Zustand erneut einsetzen.
    if (transfer) {
      const hex = Buffer.from(JSON.stringify(valid)).toString('hex');
      await admin('sqlite3', telemetry + '/events.db',
        '"UPDATE queue SET data=CAST(X\'' + hex + '\' AS TEXT) WHERE id=1"');
    }
    assert.ok(JSON.stringify((await queue()).slice(0, 2)) === JSON.stringify(valid),
      'Echte, gefüllte Telemetriedatenbank fehlt');
    await admin('mkdir', '-p', shopping, prefs);
    const owner = randomUUID();
    const itemId = randomUUID();
    const cart = { owner, home: randomUUID(), name: 'Testhaushalt', membership: randomUUID(),
      trip: { id: randomUUID(), shopperName: 'Testperson', mine: true, status: 'OPEN', version: 0, items: [] },
      available: [{ id: itemId, name: 'Testartikel', unit: 'Stück', quantity: 1, recipient: 'ALL', ownerName: null }],
      changes: [{ itemId, quantity: 1, version: 0, eventId: randomUUID() }] };
    const body = Buffer.from(JSON.stringify(cart)).toString('hex');
    const cartSql = 'CREATE TABLE IF NOT EXISTS cart (id INTEGER PRIMARY KEY CHECK(id=1), owner TEXT NOT NULL, waiting INTEGER NOT NULL, body TEXT NOT NULL); ' +
      "INSERT OR REPLACE INTO cart VALUES (1,'" + owner + "',1,CAST(X'" + body + "' AS TEXT))";
    await admin('sqlite3', shopping + '/cart.db', '"' + cartSql + '"');
    assert.equal(await admin('sqlite3', shopping + '/cart.db', '"SELECT waiting FROM cart WHERE id=1"'), '1');
    const xml = '<map><string name="qa">' + mode + '</string></map>';
    await writeFile(fixture, xml);
    await adb('push', fixture, remote);
    const control = data + '/files/restore-control-' + mode;
    const allowedPref = prefs + '/restore-control-' + mode + '.xml';
    for (const path of [control, allowedPref, prefs + '/SecureStore.xml']) {
      await admin('cp', remote, path);
      assert.equal(await admin('cat', path), xml);
    }
    for (const dir of [telemetry, shopping]) {
      for (const suffix of ['', '-wal', '-shm', '-journal']) {
        await admin('cp', control, dir + '/qa-sentinel' + suffix);
      }
    }
    const backup = await shell('bmgr', 'backupnow', app);
    assert.ok(backup.includes('Package ' + app + ' with result: Success'), 'Sicherung fehlgeschlagen');
    await admin('mv', control, control + '.before');
    await admin('mv', allowedPref, allowedPref + '.before');
    const sets = await shell('bmgr', 'list', 'sets');
    const token = sets.match(/^\s*([0-9a-f]+)\s*:/im)?.[1];
    assert.ok(token, 'Lokaler Wiederherstellungspunkt fehlt');
    assert.match(await shell('bmgr', 'restore', token, app), /restoreFinished: 0/);
    assert.equal(await admin('cat', control), xml);
    assert.equal(await admin('cat', allowedPref), xml);
    for (const path of [telemetry, shopping, prefs + '/SecureStore.xml']) {
      assert.equal(await exists(path), false, 'Geschützter Testpfad wiederhergestellt');
    }
    console.log(mode, '– Sicherung und Wiederherstellung erfolgreich, 2 Kontrollen erhalten, 3 geschützte Pfade fehlen');
  }
} finally {
  await shell('bmgr', 'enable', 'false');
  await shell('settings', 'delete', 'secure', parameter);
  await shell('bmgr', 'transport', prior);
  await shell('rm', '-f', remote);
  await rm(scratch, { recursive: true, force: true });
}
