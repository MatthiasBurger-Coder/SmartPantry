import { afterEach, beforeEach, expect, test, vi } from 'vitest';
import contract from '../../../contracts/openapi.json';
import { BufferedLogger, type Delivery, type LogTransport, type Options, type Pending } from '../index';
import { MemoryLogBuffer } from '../admin';

const examples = contract.paths['/api/telemetry/logs'].post.requestBody.content['application/json'].examples;
const id = (n: number) => '00000000-0000-4000-8000-' + String(n).padStart(12, '0');
const tick = (ms = 0) => vi.advanceTimersByTimeAsync(ms);
const ok = { status: 204 };
const deferred = () => Promise.withResolvers<Delivery>();

function setup(settings: Partial<Options> = {}, buffer = new MemoryLogBuffer()) {
  let index = 0;
  const send = vi.fn<LogTransport['send']>().mockResolvedValue(ok);
  const logger = new BufferedLogger(buffer, { send }, {
    active: true, online: true, source: 'ADMIN', now: Date.now, uuid: () => id(++index), ...settings
  });
  const events = (call = 0) => JSON.parse(send.mock.calls[call][0]).events as Pending['event'][];
  const pending = () => buffer.transact(rows => structuredClone(rows));
  return { logger, send, events, pending, buffer };
}

beforeEach(() => {
  vi.useFakeTimers();
  vi.setSystemTime(new Date('2026-12-27T00:00:00Z'));
});
afterEach(() => vi.useRealTimers());

test.each(['ADMIN', 'MOBILE'] as const)('LOG-10-1 · %s nur v1-Felder aus dem Vertragsbeispiel', async source => {
  const example = examples[source].value.events[0];
  vi.setSystemTime(new Date(example.timestamp));
  const { logger, pending, events } = setup({ source, uuid: () => example.eventId });
  // @ts-expect-error Fremde Codes dürfen auch aus untypisiertem JavaScript nicht eintreten.
  logger.log('ERROR', 'synthetic secret\r\n');
  // @ts-expect-error Keine Objekte mit impliziter String-Konvertierung.
  logger.log('WARN', 'UI_ERROR', { toString: () => id(1) });
  logger.log('WARN', 'UI_ERROR', 'synthetic');
  expect(await pending()).toEqual([]);
  logger.log(source === 'ADMIN' ? 'WARN' : 'ERROR', source === 'ADMIN' ? 'UI_ERROR' : 'API_TIMEOUT',
    'correlationId' in example ? example.correlationId : undefined);
  await tick(5000);
  expect(events()).toEqual([{ ...example, timestamp: new Date(example.timestamp).toISOString() }]);
});

test('LOG-10-1/2 · 101 Einträge offline, während der Übertragung erneut überfüllt', async () => {
  const { logger, send, events, pending } = setup({ online: false });
  const reply = deferred();
  send.mockReturnValueOnce(reply.promise);
  for (let i = 0; i < 101; i++) logger.log('WARN', 'API_TIMEOUT');
  await tick(10_000);
  expect(send).not.toHaveBeenCalled();
  expect(await pending()).toHaveLength(100);
  logger.setState(true, true);
  await tick();
  expect(events().map(e => e.eventId)).toEqual(Array.from({ length: 20 }, (_, i) => id(i + 2)));
  for (let i = 0; i < 100; i++) logger.log('WARN', 'API_FAILURE');
  await tick();
  expect(send).toHaveBeenCalledTimes(1);
  logger.setState(false, true);
  reply.resolve(ok);
  await tick();
  expect(await pending()).toHaveLength(100);
  expect((await pending())[0].event.eventId).toBe(id(102));
});

test('LOG-10-2 · Kein Leerlaufversand, verspätete Bestätigung entfernt nur die erste ID', async () => {
  const { logger, send, pending } = setup();
  const reply = deferred();
  send.mockReturnValueOnce(reply.promise);
  await tick(20_000);
  logger.log('WARN', 'UI_ERROR');
  await tick(4999);
  expect(send).not.toHaveBeenCalled();
  await tick(1);
  logger.log('ERROR', 'UNHANDLED_REJECTION');
  reply.resolve(ok);
  await tick();
  expect((await pending()).map(row => row.event.eventId)).toEqual([id(2)]);
  await tick(20_000);
  expect(send).toHaveBeenCalledTimes(2);
  expect(await pending()).toEqual([]);
});

test('LOG-10-2 · Bytebudget einschließlich Hülle, größtes passendes Präfix', async () => {
  const entry = { eventId: id(1), timestamp: new Date().toISOString(), level: 'WARN',
    source: 'ADMIN', eventCode: 'UI_ERROR' };
  const maxBytes = Buffer.byteLength(JSON.stringify({ schemaVersion: 1, events: [entry, entry] }));
  const { logger, events, send } = setup({ maxBytes });
  for (let i = 0; i < 3; i++) logger.log('WARN', 'UI_ERROR');
  await tick(5000);
  expect(Buffer.byteLength(send.mock.calls[0][0])).toBe(maxBytes);
  expect(events()).toHaveLength(2);
  expect(events(1).map(e => e.eventId)).toEqual([id(3)]);
});

test('LOG-10-3 · Abbruch, Netzfehler, Offline-Pause, Wartefrist, stabile Kennungen', async () => {
  const { logger, send, pending } = setup({ batchSize: 1 });
  send.mockReturnValueOnce(deferred().promise).mockRejectedValueOnce(new Error('offline'))
    .mockResolvedValueOnce({ status: 429, retryAfterMs: 10_000 });
  logger.log('ERROR', 'API_TIMEOUT', id(99));
  await tick(5000);
  expect(send.mock.calls[0][1].aborted).toBe(true);
  await tick(999);
  expect(send).toHaveBeenCalledTimes(1);
  await tick(1);
  logger.setState(true, false);
  await tick(8000);
  expect(send).toHaveBeenCalledTimes(2);
  logger.setState(true, true);
  await tick(9999);
  expect(send).toHaveBeenCalledTimes(3);
  await tick(1);
  expect(send).toHaveBeenCalledTimes(4);
  expect(new Set(send.mock.calls.map(([body]) => body)).size).toBe(1);
  expect(await pending()).toEqual([]);
});

test.each([400, 503])('LOG-10-4 · Nach HTTP %i blockiert die erste Kette den Nachfolger nicht', async status => {
  const { logger, send, events, pending } = setup({ batchSize: 1 });
  const failures = status === 400 ? 1 : 4;
  for (let i = 0; i < failures; i++) send.mockResolvedValueOnce({ status });
  logger.log('ERROR', 'API_FAILURE');
  logger.log('ERROR', 'API_TIMEOUT');
  await tick(6999);
  if (status === 503) expect(send).toHaveBeenCalledTimes(3);
  await tick(10_000);
  expect(send).toHaveBeenCalledTimes(failures + 1);
  expect(events(failures)[0].eventId).toBe(id(2));
  expect(await pending()).toEqual([]);
});

test('LOG-10-5/6 · Neustart offline, Update, Ablauf und doppeltes Aktivieren', async () => {
  const first = setup({ source: 'MOBILE', batchSize: 2, maxAgeMs: 20_001 });
  first.send.mockResolvedValueOnce({ status: 503 }).mockResolvedValueOnce({ status: 429, retryAfterMs: 19_000 });
  first.logger.log('WARN', 'API_FAILURE');
  await tick(1000);
  first.logger.log('WARN', 'UI_ERROR');
  await tick(1000);
  const saved = await first.pending();
  expect(saved.map(row => row.attempts)).toEqual([2, 2]);
  expect(saved[0].retryAt).toBe(Date.now() + 19_000);
  first.logger.stop();
  await tick(18_000);
  const next = setup({ source: 'MOBILE', maxAgeMs: 20_001, online: false, active: false }, first.buffer);
  next.send.mockResolvedValue({ status: 503 });
  next.logger.setState(true, false);
  await tick(1);
  expect(await next.pending()).toEqual([saved[1]]);
  next.logger.setState(true, true);
  next.logger.setState(true, true);
  await tick(998);
  expect(next.send).not.toHaveBeenCalled();
  await tick(1);
  expect(next.events()).toEqual([saved[1].event]);
  await tick(5000);
  expect(next.send).toHaveBeenCalledTimes(1);
  expect(await next.pending()).toEqual([]);
});

test('LOG-10-5 · Versuche vor Versand sichern, Restbudget überlebt den Neustart', async () => {
  const first = setup({ source: 'MOBILE', batchSize: 1 });
  first.send.mockResolvedValue({ status: 503 });
  first.logger.log('ERROR', 'API_FAILURE');
  await tick(1000);
  first.logger.stop();
  const next = setup({ source: 'MOBILE' }, first.buffer);
  const recorded: number[] = [];
  next.send.mockImplementation(async () => {
    recorded.push((await next.pending())[0].attempts);
    return { status: 503 };
  });
  await tick(1999);
  expect(next.send).not.toHaveBeenCalled();
  await tick(5000);
  expect(recorded).toEqual([3, 4]);
  expect(await next.pending()).toEqual([]);
});

test('LOG-10-2 · Ein zu großer Kopf wird verworfen, ohne die Warteschlange zu sperren', async () => {
  const { logger, events, pending } = setup({ maxBytes: 220 });
  logger.log('ERROR', 'API_TIMEOUT', id(99));
  logger.log('WARN', 'UI_ERROR');
  await tick(5000);
  expect(events().map(e => e.eventId)).toEqual([id(2)]);
  expect(await pending()).toEqual([]);
});

test('LOG-10-5 · Beim Start abgelaufene, ungültige und erschöpfte Einträge verwerfen', async () => {
  const buffer = new MemoryLogBuffer();
  const now = Date.now();
  const event: Pending['event'] = { ...examples.MOBILE.value.events[0], source: 'MOBILE',
    eventCode: 'API_TIMEOUT', level: 'ERROR' };
  const entry = { event, insertedAt: now - 86_400_000, attempts: 2, retryAt: now + 5000 };
  await buffer.transact(rows => rows.push(entry, { ...entry, insertedAt: now, attempts: 4 },
    { ...entry, insertedAt: now, event: { ...event, eventId: 'invalid' } }));
  const { send, pending } = setup({ source: 'MOBILE' }, buffer);
  await tick(10_000);
  expect(await pending()).toEqual([]);
  expect(send).not.toHaveBeenCalled();
});

test('LOG-10-5 · Bei Zustandswechsel während der Reservierung keinen Versuch verlieren', async () => {
  const { logger, pending, send } = setup({ source: 'MOBILE', batchSize: 1, online: false });
  logger.log('WARN', 'API_FAILURE');
  await tick();
  logger.setState(true, true);
  logger.log('WARN', 'UI_ERROR');
  logger.setState(true, false);
  await tick(10_000);
  expect((await pending()).map(row => row.attempts)).toEqual([0, 0]);
  expect(send).not.toHaveBeenCalled();
  logger.setState(true, true);
  await tick();
  expect(send).toHaveBeenCalledTimes(2);
});

test('LOG-10-4 · Ausfall des Puffers bleibt für die Fachanwendung folgenlos', async () => {
  const buffer = new MemoryLogBuffer();
  const transaction = vi.spyOn(buffer, 'transact').mockRejectedValue(new Error('synthetic'));
  const { logger, send } = setup({}, buffer);
  expect(() => logger.log('ERROR', 'API_FAILURE')).not.toThrow();
  await tick(5000);
  expect(transaction).toHaveBeenCalledTimes(3);
  expect(send).not.toHaveBeenCalled();
});

test('LOG-10-1 · Fehlerhafte UUID-Quelle, doppelte Kennung und abgeschalteter Logger', async () => {
  const uuid = vi.fn(() => id(1)).mockImplementationOnce(() => { throw new Error('synthetic'); });
  const { logger, send, pending } = setup({ uuid });
  logger.log('ERROR', 'API_TIMEOUT');
  logger.log('WARN', 'UI_ERROR');
  logger.log('ERROR', 'UNHANDLED_REJECTION');
  await tick();
  logger.stop();
  logger.log('ERROR', 'API_FAILURE');
  await tick(5000);
  expect(uuid).toHaveBeenCalledTimes(3);
  expect((await pending()).map(row => row.event.eventCode)).toEqual(['UI_ERROR']);
  expect(send).not.toHaveBeenCalled();
});
