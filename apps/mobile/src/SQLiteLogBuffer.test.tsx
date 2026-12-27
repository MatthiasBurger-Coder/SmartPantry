import type { SQLiteDatabase } from 'expo-sqlite';
import type { Pending } from '@smartpantry/logging';
import { SQLiteLogBuffer } from './SQLiteLogBuffer';
import { subscribeErrors } from './runtimeErrors';

const { DatabaseSync } = require('node:sqlite');
const fs = require('node:fs');
const filename = require('node:path').join(require('node:os').tmpdir(), 'pantry-' + require('node:crypto').randomUUID());
let db: any;
const open = async () => {
  db = new DatabaseSync(filename);
  return {
    async withExclusiveTransactionAsync(callback: (tx: object) => Promise<void>) {
      db.exec('BEGIN EXCLUSIVE');
      try {
        await callback({
          execAsync: (sql: string) => db.exec(sql),
          getFirstAsync: (sql: string) => db.prepare(sql).get(),
          runAsync: (sql: string, value: string) => db.prepare(sql).run(value)
        });
        db.exec('COMMIT');
      } catch (error) {
        db.exec('ROLLBACK');
        throw error;
      }
    }
  } as unknown as SQLiteDatabase;
};
afterEach(() => {
  db?.close();
  db = undefined;
  if (fs.existsSync(filename)) fs.unlinkSync(filename);
});

const row = (n: number): Pending => ({
  insertedAt: n, attempts: 2, retryAt: 12345,
  event: { eventId: '00000000-0000-4000-8000-' + String(n).padStart(12,'0'),
    source: 'MOBILE', level: 'ERROR', eventCode: 'UI_ERROR', timestamp: new Date(n).toISOString() }
});

test('LOG-12 · 501 Einträge, Neustart, Ablauf und Migration', async () => {
  const buffer = new SQLiteLogBuffer(open, () => 600);
  await Promise.all(Array.from({length:501}, (_, i) => buffer.transact(rows => rows.push(row(i+1)))));
  db.close();
  const next = new SQLiteLogBuffer(open, () => 601);
  expect(await next.transact(rows => rows)).toEqual(Array.from({length:500}, (_, i) => row(i+2)));
  db.prepare('UPDATE queue SET data=?').run(JSON.stringify([row(1),row(60001),null,
    {...row(9), attempts:4}, {...row(10),event:{source:'ADMIN'}}]));
  db.close();
  const upgrade = new SQLiteLogBuffer(open, () => 86400001);
  expect(await upgrade.transact(rows => rows)).toEqual([row(60001)]);
  expect(JSON.parse(db.prepare('SELECT data FROM queue').get().data)).toEqual([row(60001)]);
});

test('LOG-12 · Speicherfehler, Kapazität und Alter im RAM', async () => {
  let now = 100;
  const buffer = new SQLiteLogBuffer(async () => { throw Error('full'); }, () => now, 3);
  for (const n of [1,2,3,4]) await buffer.transact(rows => rows.push(row(n)));
  expect(await buffer.transact(rows => rows)).toEqual([row(2), row(3), row(4)]);
  now = 86400004;
  expect(await buffer.transact(rows => rows)).toEqual([]);
});

test('LOG-14-2 · RAM-Fallback behält das Ereignis ohne sensible Zusatzfelder', async () => {
  const markers = ['password', 'token', 'address', 'receipt'].map(key => 'synthetic-' + key);
  const openFailed = jest.fn(async () => { throw Error(markers.join(' ')); });
  const buffer = new SQLiteLogBuffer(openFailed, () => 100);
  const safe = row(1);
  const unsafe = { ...safe, detail: markers, event: { ...safe.event, detail: markers } };
  await buffer.transact(rows => rows.push(unsafe));
  const pending = await buffer.transact(rows => rows);
  expect(openFailed).toHaveBeenCalledTimes(1);
  expect(pending.length === 1 && pending[0].event.eventId === safe.event.eventId).toBe(true);
  expect(markers.some(marker => JSON.stringify(pending).includes(marker))).toBe(false);
});

test('LOG-11 · native Handler leiten weiter und werden abgebaut', () => {
  const previous = jest.fn();
  const capture = jest.fn();
  let handler = previous;
  let tracker: any;
  const stop = subscribeErrors(capture, {
    ErrorUtils: { getGlobalHandler: () => handler, setGlobalHandler: h => { handler = h as typeof previous; } },
    HermesInternal: { enablePromiseRejectionTracker: t => { tracker = t; } }
  });
  const error = new Error('synthetic');
  handler(error,true);
  expect(previous).toHaveBeenCalledWith(error,true);
  expect(capture).toHaveBeenCalledWith(error,'UI_ERROR');
  expect(tracker.allRejections).toBe(true);
  stop();
  expect(handler).toBe(previous);
});

test('LOG-12 · Öffnung erholt sich und führt alte und neue Einträge begrenzt zusammen', async () => {
  let now = 100;
  const old = new SQLiteLogBuffer(open, () => now, 3);
  await old.transact(rows => rows.push(row(1),row(2)));
  db.close();
  let denied = true;
  const next = new SQLiteLogBuffer(async () => {
    if (denied) throw Error('denied');
    return open();
  }, () => now, 3);
  await next.transact(rows => rows.push(row(3),row(4)));
  denied = false;
  now += 30000;
  expect(await next.transact(rows => rows)).toEqual([row(2), row(3), row(4)]);
});
