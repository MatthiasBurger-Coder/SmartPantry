import { BufferedLogger, type LogBuffer, type LogTransport, type Options, type Pending } from './index';

export class MemoryLogBuffer implements LogBuffer {
  private rows: Pending[] = [];

  async transact<T>(change: (rows: Pending[]) => T) {
    const next = this.rows.map(row => ({ ...row }));
    const result = change(next);
    this.rows = next;
    return result;
  }
}

export class HttpLogTransport implements LogTransport {
  constructor(private readonly request: typeof fetch) {}

  async send(body: string, signal: AbortSignal) {
    const response = await this.request('/api/telemetry/logs', {
      method: 'POST', credentials: 'omit', redirect: 'error', referrerPolicy: 'no-referrer',
      headers: { 'Content-Type': 'application/json' }, body, signal
    });
    const delay = response.headers.get('Retry-After');
    const retryAfterMs = delay && /^\d+$/.test(delay) ? Number(delay) * 1000 : 0;
    return { status: response.status, retryAfterMs };
  }
}

// Den unverpackten Transport vor der Instrumentierung der Fachanfragen übergeben.
export function createLogger(options: Partial<Omit<Options, 'source'>> = {}, request = fetch) {
  return new BufferedLogger(new MemoryLogBuffer(), new HttpLogTransport(request), {
    now: Date.now, uuid: () => crypto.randomUUID(), active: true, online: navigator.onLine,
    ...options, source: 'ADMIN'
  });
}
