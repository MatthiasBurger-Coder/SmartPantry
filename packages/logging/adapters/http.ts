import { uuid, type AppLogger, type LogEntry, type LogTransport } from '../application/model';

const path = '/api/telemetry/logs';
const header = 'X-Correlation-ID';

export class HttpLogTransport implements LogTransport {
  async send(batch: LogEntry[]) {
    const response = await fetch(path, {
      method: 'POST', headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(batch), signal: AbortSignal.timeout(5000),
      credentials: 'omit', redirect: 'error', referrerPolicy: 'no-referrer'
    });
    if (response.status === 204) return 'accepted' as const;
    if ([400, 403, 413, 415].includes(response.status)) return 'discard' as const;
    return 'retry' as const;
  }
}

export function loggedFetch(logger: AppLogger, request = fetch): typeof fetch {
  return async (input, init) => {
    const url = new URL(input instanceof Request ? input.url : input, location.href);
    if (url.origin !== location.origin || !url.pathname.startsWith('/api/') || url.pathname === path)
      return request(input, init);
    let id: string;
    try { id = crypto.randomUUID(); } catch { return request(input, init); }
    const headers = new Headers(init?.headers ?? (input instanceof Request ? input.headers : undefined));
    headers.set(header, id);
    function report() {
      try { logger.error('HTTP_FAILURE', id); } catch { /* Antwort unverändert weitergeben */ }
    }
    let response;
    try {
      response = await request(input, { ...init, headers });
    } catch (error) {
      report();
      throw error;
    }
    const returned = response.headers.get(header);
    if (returned && uuid.test(returned)) id = returned;
    if (!response.ok) report();
    return response;
  };
}
