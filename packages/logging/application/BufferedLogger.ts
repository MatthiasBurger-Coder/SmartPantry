import { valid, type AppLogger, type Code, type LogBuffer, type LogEntry, type LogTransport, type Source } from './model';

export class BufferedLogger implements AppLogger {
  private timer?: ReturnType<typeof setTimeout>;
  private sending = false;
  private failures = 0;
  private stopped = false;

  constructor(private source: Source, private buffer: LogBuffer, private transport: LogTransport,
              private capacity = 100, private online = () => true) {}

  private update(add?: LogEntry, remove = new Set<string>()) {
    const now = Date.now();
    return this.buffer.update(entries => {
      if (add) entries.push(add);
      return entries.filter(e => valid(e, this.source) && !remove.has(e.eventId)
        && Date.parse(e.timestamp) > now - 86400000 && Date.parse(e.timestamp) <= now).slice(-this.capacity);
    });
  }

  error(eventCode: Code, correlationId?: string) {
    try {
      const entry: LogEntry = { schemaVersion: 1, source: this.source, eventCode, level: 'ERROR',
        eventId: crypto.randomUUID(), timestamp: new Date().toISOString(), correlationId };
      if (!valid(entry, this.source)) return;
      void this.update(entry).then(entries => {
        if (entries.length >= 20 && !this.failures) void this.flush();
        else this.schedule();
      }).catch(() => {});
    } catch { /* Auch ohne sichere Zufallsquelle bleibt die Oberfläche nutzbar. */ }
  }

  private schedule() {
    if (this.timer || this.stopped || this.sending || !this.online()) return;
    this.timer = setTimeout(() => void this.flush(), 1000 * 2 ** this.failures);
  }

  async flush() {
    if (this.sending || this.stopped) return;
    clearTimeout(this.timer);
    this.timer = undefined;
    this.sending = true;
    let more = false;
    try {
      const entries = await this.update();
      if (!this.online() || !entries.length) return;
      const batch = entries.slice(0, 20);
      const result = await this.transport.send(batch);
      if (result === 'retry') throw new Error();
      this.failures = 0;
      more = (await this.update(undefined, new Set(batch.map(e => e.eventId)))).length > 0;
    } catch {
      more = ++this.failures <= 3;
    } finally {
      this.sending = false;
      if (more) this.schedule();
    }
  }

  stop() {
    this.stopped = true;
    clearTimeout(this.timer);
  }
}
