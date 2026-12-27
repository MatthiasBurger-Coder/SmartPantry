import { HttpLogTransport } from './http';
export { HttpLogTransport } from './http';
import { BufferedLogger, type LogBuffer, type Options, type Pending } from './index';

export class MemoryLogBuffer implements LogBuffer {
  private rows: Pending[] = [];

  async transact<T>(change: (rows: Pending[]) => T) {
    const next = this.rows.map(row => ({ ...row }));
    const result = change(next);
    this.rows = next;
    return result;
  }
}

// Den unverpackten Transport vor der Instrumentierung der Fachanfragen übergeben.
export function createLogger(options: Partial<Omit<Options, 'source'>> = {}, request = fetch) {
  return new BufferedLogger(new MemoryLogBuffer(), new HttpLogTransport(request), {
    now: Date.now, uuid: () => crypto.randomUUID(), active: true, online: navigator.onLine,
    ...options, source: 'ADMIN'
  });
}
