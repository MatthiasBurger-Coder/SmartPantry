export type LogLevel = 'WARN' | 'ERROR';
export type LogEntry = Readonly<{
  eventId: string;
  timestamp: string;
  level: LogLevel;
  source: 'ADMIN' | 'MOBILE';
  eventCode: 'UI_ERROR' | 'UNHANDLED_REJECTION' | 'API_FAILURE' | 'API_TIMEOUT';
  correlationId?: string;
}>;

export interface AppLogger {
  log(level: LogLevel, code: LogEntry['eventCode'], correlationId?: string): void;
}

// Die lokalen Felder verlassen den Puffer nie. Die Reihenfolge ist die Einfügereihenfolge.
export interface Pending {
  event: LogEntry;
  insertedAt: number;
  attempts: number;
  retryAt: number;
}

export interface LogBuffer {
  // Aufrufe geordnet und atomar ausführen. Erst nach Commit auflösen.
  transact<T>(change: (rows: Pending[]) => T): Promise<T>;
}

export interface Delivery {
  status: number;
  retryAfterMs?: number;
}

export interface LogTransport {
  send(body: string, signal: AbortSignal): Promise<Delivery>;
}

export interface Options {
  source: LogEntry['source'];
  uuid: () => string;
  now: () => number;
  active: boolean;
  online: boolean;
  capacity?: number;
  maxAgeMs?: number;
  batchSize?: number;
  maxBytes?: number;
  intervalMs?: number;
  timeoutMs?: number;
  retries?: number;
}

const uuid = /^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;
const utc = /^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}(?:\.\d+)?Z$/;
const codes = ['UI_ERROR', 'UNHANDLED_REJECTION', 'API_FAILURE', 'API_TIMEOUT'];
const validId = (id: unknown) => typeof id === 'string' && uuid.test(id);

// Auch nach einem Update nur geprüfte, neu aufgebaute Einträge versenden.
export function sanitize(entry: LogEntry, expected: LogEntry['source']): LogEntry | undefined {
  const { eventId, timestamp, source, level, eventCode, correlationId } = entry;
  if (!validId(eventId) || (correlationId !== undefined && !validId(correlationId)) ||
      typeof timestamp !== 'string' || !utc.test(timestamp) || !Number.isFinite(Date.parse(timestamp)) ||
      new Date(timestamp).toISOString().slice(0, 19) !== timestamp.slice(0, 19) ||
      source !== expected || !['ADMIN', 'MOBILE'].includes(source) ||
      !['WARN', 'ERROR'].includes(level) || !codes.includes(eventCode)) return;
  const safe = { eventId, timestamp, source, level, eventCode };
  return correlationId === undefined ? safe : { ...safe, correlationId };
}

function remove(rows: Pending[], ids: Set<string>) {
  for (let i = rows.length - 1; i >= 0; i--) {
    if (ids.has(rows[i].event.eventId)) rows.splice(i, 1);
  }
}

interface Batch {
  body: string;
  ids: Set<string>;
  attempt: number;
  expiresAt: number;
  previousDeadline: number;
}

export class BufferedLogger implements AppLogger {
  private timer?: ReturnType<typeof setTimeout>;
  private busy = false;
  private changed = false;
  private stopped = false;
  private active: boolean;
  private online: boolean;
  private readonly limits;

  constructor(private readonly buffer: LogBuffer, private readonly transport: LogTransport,
              private readonly options: Options) {
    this.active = options.active;
    this.online = options.online;
    const mobile = options.source === 'MOBILE';
    this.limits = {
      capacity: options.capacity ?? (mobile ? 500 : 100),
      maxAgeMs: options.maxAgeMs ?? (mobile ? 86_400_000 : Infinity),
      batchSize: options.batchSize ?? 20,
      maxBytes: options.maxBytes ?? 65_536,
      intervalMs: options.intervalMs ?? 5000,
      timeoutMs: options.timeoutMs ?? 5000,
      retries: options.retries ?? 3
    };
    this.wake();
  }

  log(level: LogLevel, eventCode: LogEntry['eventCode'], correlationId?: string) {
    if (this.stopped) return;
    try {
      const insertedAt = this.options.now();
      const event = sanitize({
        level, eventCode, source: this.options.source, correlationId,
        timestamp: new Date(insertedAt).toISOString(), eventId: this.options.uuid()
      }, this.options.source);
      if (!event) return;
      void this.buffer.transact(rows => {
        if (rows.some(row => row.event.eventId === event.eventId)) return;
        rows.push({ event, insertedAt, attempts: 0, retryAt: 0 });
        if (rows.length > this.limits.capacity) rows.splice(0, rows.length - this.limits.capacity);
      }).then(() => this.wake()).catch(() => {});
    } catch {
      // Telemetrie darf weder die Fachaktion stören noch selbst Fehlerereignisse erzeugen.
    }
  }

  setState(active: boolean, online: boolean) {
    this.active = active;
    this.online = online;
    this.wake();
  }

  stop() {
    this.stopped = true;
    clearTimeout(this.timer);
  }

  private wake() {
    clearTimeout(this.timer);
    if (this.stopped || !this.active) return;
    if (this.busy) {
      this.changed = true;
      return;
    }
    this.busy = true;
    void this.process().catch(() => {
      this.schedule(this.limits.intervalMs);
    }).finally(() => {
      this.busy = false;
      if (this.changed) {
        this.changed = false;
        this.wake();
      }
    });
  }

  private schedule(delay: number) {
    if (!this.stopped && this.active && Number.isFinite(delay)) {
      this.timer = setTimeout(() => this.wake(), Math.min(delay, 2_147_483_647));
    }
  }

  private reserve(rows: Pending[]): Batch | undefined {
    const now = this.options.now();
    const { maxAgeMs, retries, intervalMs, batchSize, maxBytes } = this.limits;
    for (let i = rows.length - 1; i >= 0; i--) {
      const row = rows[i];
      const safe = row.event && sanitize(row.event, this.options.source);
      if (!safe || !Number.isSafeInteger(row.insertedAt) || now >= row.insertedAt + maxAgeMs ||
          !Number.isSafeInteger(row.attempts) || row.attempts < 0 || row.attempts > retries ||
          !Number.isSafeInteger(row.retryAt) || row.retryAt < 0) rows.splice(i, 1);
      else row.event = safe;
    }
    while (rows.length && this.active && !this.stopped) {
      const first = rows[0];
      const due = first.attempts ? first.retryAt :
        rows.length >= batchSize ? now : first.insertedAt + intervalMs;
      if (!this.online || due > now) {
        this.schedule(Math.min(first.insertedAt + maxAgeMs, this.online ? due : Infinity) - now);
        return;
      }

      const events: LogEntry[] = [];
      let body = '';
      for (const row of rows) {
        // Keine neuen Ereignisse in eine laufende Wiederholung aufnehmen.
        if (row.attempts !== first.attempts || row.retryAt !== first.retryAt || events.length >= batchSize) break;
        const candidate = JSON.stringify({ schemaVersion: 1, events: [...events, row.event] });
        // Sämtliche erlaubten Schlüssel und Werte sind ASCII und damit ein Byte pro Zeichen.
        if (candidate.length > maxBytes) break;
        events.push(row.event);
        body = candidate;
      }
      if (!events.length) {
        rows.shift();
        continue;
      }

      const attempt = first.attempts + 1;
      const previousDeadline = first.retryAt;
      const expiresAt = Math.min(...rows.slice(0, events.length).map(row => row.insertedAt + maxAgeMs));
      for (const row of rows.slice(0, events.length)) {
        row.attempts = attempt;
        row.retryAt = now + 1000 * 2 ** (attempt - 1);
      }
      return { body, attempt, previousDeadline, expiresAt, ids: new Set(events.map(event => event.eventId)) };
    }
  }

  private async process() {
    const batch = await this.buffer.transact(rows => this.reserve(rows));
    if (!batch) return;
    // Während eines asynchronen Commit kann sich der App-Zustand ändern.
    if (!this.online || !this.active || this.stopped || this.options.now() >= batch.expiresAt) {
      await this.buffer.transact(rows => {
        for (const row of rows) {
          if (batch.ids.has(row.event.eventId)) {
            row.attempts--;
            row.retryAt = batch.previousDeadline;
          }
        }
      });
      this.changed = true;
      return;
    }

    const { status, retryAfterMs = 0 } = await this.deliver(batch.body);
    const retry = status === 0 || status === 429 || (status >= 500 && status < 600);
    const deadline = this.options.now() + Math.max(retryAfterMs, 1000 * 2 ** (batch.attempt - 1));
    await this.buffer.transact(rows => {
      if (!retry || batch.attempt > this.limits.retries) remove(rows, batch.ids);
      else for (const row of rows) {
        if (batch.ids.has(row.event.eventId)) row.retryAt = deadline;
      }
    });
    this.changed = true;
  }

  private async deliver(body: string): Promise<Delivery> {
    const controller = new AbortController();
    let timer: ReturnType<typeof setTimeout> | undefined;
    try {
      const timeout = new Promise<Delivery>(resolve => {
        timer = setTimeout(() => {
          resolve({ status: 0 });
          controller.abort();
        }, this.limits.timeoutMs);
      });
      return await Promise.race([this.transport.send(body, controller.signal), timeout]);
    } catch {
      return { status: 0 };
    } finally {
      clearTimeout(timer);
    }
  }
}

export function captureFailures(logger: AppLogger) {
  const seen = new WeakSet<object>();
  return (identity: unknown, code: 'UI_ERROR' | 'UNHANDLED_REJECTION') => {
    if (identity && typeof identity === 'object') {
      if (seen.has(identity)) return;
      seen.add(identity);
    }
    logger.log('ERROR', code);
  };
}
