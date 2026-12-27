import { afterEach, expect, test, vi } from 'vitest';
import { http, HttpResponse } from 'msw';
import { setupServer } from 'msw/node';
import { createLogger } from '../admin';

const server = setupServer();
const origin = 'https://synthetic.invalid';
const endpoint = origin + '/api/telemetry/logs';

afterEach(() => {
  server.close();
  vi.useRealTimers();
});

test('LOG-10-2/3 · MSW prüft anonymen Versand, Timeout, 503, Retry-After und 204', async () => {
  server.listen({ onUnhandledRequest: 'error' });
  vi.useFakeTimers({ toFake: ['Date', 'setTimeout', 'clearTimeout'] });
  const start = Date.now();
  const sent: { time: number; body: string; credentials: string; contentType: string | null }[] = [];
  server.use(http.post(endpoint, async ({ request }) => {
    sent.push({ time: Date.now() - start, body: await request.text(), credentials: request.credentials,
      contentType: request.headers.get('content-type') });
    if (sent.length === 1) {
      await new Promise(resolve => request.signal.addEventListener('abort', resolve, { once: true }));
    }
    if (sent.length === 2) return new HttpResponse(null, { status: 503 });
    if (sent.length === 3) return new HttpResponse(null, { status: 429, headers: { 'Retry-After': '10' } });
    return new HttpResponse(null, { status: 204 });
  }));
  const request = vi.fn<typeof fetch>((path, init) => fetch(new URL(String(path), origin), init));
  const logger = createLogger({ batchSize: 1, online: true }, request);
  logger.log('ERROR', 'API_TIMEOUT');
  for (const delay of [0, 5000, 1000, 2000, 10_000, 30_000]) {
    await vi.advanceTimersByTimeAsync(delay);
    await new Promise<void>(resolve => setImmediate(resolve));
  }
  logger.stop();
  expect(sent.map(row => row.time)).toEqual([0, 6000, 8000, 18_000]);
  expect(new Set(sent.map(row => row.body)).size).toBe(1);
  expect(request).toHaveBeenCalledTimes(4);
  for (const [path, init] of request.mock.calls) {
    expect(path).toBe('/api/telemetry/logs');
    expect(init).toMatchObject({ credentials: 'omit', redirect: 'error', referrerPolicy: 'no-referrer' });
    expect(init?.headers).toEqual({ 'Content-Type': 'application/json' });
  }
  expect(sent.every(row => row.credentials === 'omit' && row.contentType === 'application/json')).toBe(true);
});
