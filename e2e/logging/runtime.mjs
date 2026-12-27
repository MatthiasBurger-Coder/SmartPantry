// LOG-11-5 · Nur mit RuntimeProbe.tsx.in in einem frischen, isolierten Testprofil.
import assert from 'node:assert/strict';
import { setTimeout as sleep } from 'node:timers/promises';
import { adb, androidProbe } from '../android.mjs';
import { queue } from './offline.mjs';

const app = 'de.smartpantry.mobile';
const android = androidProbe();

async function findButton(title) {
  const xml = await adb('exec-out', 'uiautomator', 'dump', '/dev/tty');
  const node = xml.match(/<node [^>]+>/g)?.find(n => n.includes(`package="${app}"`) &&
    n.toLowerCase().includes(`content-desc="${title.toLowerCase()}"`) && n.includes('clickable="true"'));
  const bounds = node?.match(/bounds="\[(\d+),(\d+)\]\[(\d+),(\d+)\]"/);
  if (!bounds) return;
  const [, x, y, right, bottom] = bounds.map(Number);
  return [String(Math.floor((x + right) / 2)), String(Math.floor((y + bottom) / 2))];
}

async function button(title) {
  const end = Date.now() + 30000;
  do {
    const point = await findButton(title);
    if (point) return point;
    await sleep(500);
  } while (Date.now() < end);
  assert.fail('Testschaltfläche fehlt: ' + title);
}

async function readSafe() {
  const rows = await queue();
  const raw = await adb('exec-out', 'su', '0', 'sh', '-c',
    'cat /data/data/' + app + '/files/SQLite/telemetry/events.db*');
  assert.ok(raw.startsWith('SQLite format 3') && !raw.includes('synthetic-log6-'));
  return rows;
}

assert.ok((await adb('shell', 'dumpsys', 'connectivity')).includes('Active default network: none'),
  'Flugmodus einschalten und WLAN deaktivieren');
await android.coldStart();
let saved = [];
for (const [title, code] of [['Promise', 'UNHANDLED_REJECTION'], ['Exception', 'UI_ERROR']]) {
  const point = await button(title);
  assert.ok(JSON.stringify(await readSafe()) === JSON.stringify(saved), 'Puffer nach Kaltstart verändert');
  await adb('shell', 'input', 'tap', ...point);
  const end = Date.now() + 15000;
  while (Date.now() < end && (await readSafe()).length === saved.length) await sleep(500);
  // Auch eine verzögerte zweite Meldung desselben Fehlers muss auffallen.
  await sleep(1500);
  const rows = await readSafe();
  assert.equal(rows.length, saved.length + 1);
  assert.ok(JSON.stringify(rows.slice(0, -1)) === JSON.stringify(saved));
  const { event, attempts } = rows.at(-1);
  assert.ok(event.source === 'MOBILE' && event.eventCode === code && event.level === 'ERROR');
  assert.ok(event.eventId && !saved.some(row => row.event.eventId === event.eventId));
  assert.equal(attempts, 0);
  saved = rows;
  await android.coldStart();
  await button(title);
  assert.ok(JSON.stringify(await readSafe()) === JSON.stringify(saved), 'Ereignis nach Neustart verändert');
  console.log(code, 'einmal erfasst und nach Neustart erhalten');
}
