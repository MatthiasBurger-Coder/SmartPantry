// Nur auf einem reservierten, netzlosen Test-AVD nach runtime.mjs.
import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';
import { setTimeout as sleep } from 'node:timers/promises';
import { adb, androidProbe } from '../android.mjs';
import { queue } from './offline.mjs';

const app = 'de.smartpantry.mobile';
const db = '/data/data/' + app + '/files/SQLite/telemetry/events.db';
const shell = (...args) => adb('shell', ...args);
const sql = query => shell('su', '0', 'sqlite3', db, '"' + query + '"');
const version = async () => (await shell('dumpsys', 'package', app)).match(/versionCode=(\d+)/)?.[1];
const apk = process.argv[2];
assert.ok(apk, 'Pfad zum signierten Build 3 fehlt');
assert.match(await shell('dumpsys', 'connectivity'), /Active default network: none/);
assert.equal(await version(), '2');
await shell('am', 'force-stop', app);
const saved = await queue();
assert.ok(saved.length === 2 && saved[0].event.eventCode === 'UNHANDLED_REJECTION' &&
  saved[1].event.eventCode === 'UI_ERROR', 'Frische Laufzeitprobe fehlt');
const now = Number(await sql("SELECT strftime('%s','now')*1000"));
const good = saved.map((row, i) => ({ ...row, attempts: i + 1, retryAt: now + (i + 10) * 60000 }));
const other = () => ({ ...good[0], event: { ...good[0].event, eventId: randomUUID() } });
const invalid = other();
invalid.event.source = 'WEB';
const expired = { ...other(), insertedAt: now - 86400001 };
const exhausted = { ...other(), attempts: 4 };
const staged = [...good, invalid, expired, exhausted];
const hex = Buffer.from(JSON.stringify(staged)).toString('hex');
await sql("UPDATE queue SET data=CAST(X'" + hex + "' AS TEXT) WHERE id=1");
assert.ok(JSON.stringify(await queue()) === JSON.stringify(staged), 'Fünf Prüfeinträge erwartet');
assert.match(await adb('install', '-r', apk), /Success/);
assert.equal(await version(), '3');
const rejectedIds = new Set([invalid, expired, exhausted].map(row => row.event.eventId));
for (let run = 1; run <= 2; run++) {
  await androidProbe().coldStart();
  const until = Date.now() + 30000;
  let rows;
  do {
    await sleep(500);
    rows = await queue();
  } while (rows.some(row => rejectedIds.has(row.event.eventId)) && Date.now() < until);
  assert.ok(JSON.stringify(rows.slice(0, 2)) === JSON.stringify(good), 'FIFO oder Metadaten verändert');
  assert.ok(rows.every(row => !rejectedIds.has(row.event.eventId)), 'Ungültiger Eintrag erhalten');
  assert.ok(rows.slice(2).every(row => row.event.eventCode === 'API_FAILURE'), 'Unerwartetes Ereignis');
  assert.equal(new Set(rows.map(row => row.event.eventId)).size, rows.length);
  console.log('Build 3, Kaltstart', run, '– 2 gültige Einträge erhalten, 3 ungültige entfernt');
}
