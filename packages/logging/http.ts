import type { LogTransport } from './index';

export class HttpLogTransport implements LogTransport {
  constructor(private readonly request: typeof fetch) {}

  async send(body: string, signal: AbortSignal) {
    // Browser-fetch darf den Adapter nicht als Empfänger erhalten.
    const request = this.request;
    const response = await request('/api/telemetry/logs', {
      method: 'POST', credentials: 'omit', redirect: 'error', referrerPolicy: 'no-referrer',
      headers: { 'Content-Type': 'application/json' }, body, signal
    });
    const delay = response.headers.get('Retry-After');
    const retryAfterMs = delay && /^\d+$/.test(delay) ? Number(delay) * 1000 : 0;
    return { status: response.status, retryAfterMs };
  }
}
