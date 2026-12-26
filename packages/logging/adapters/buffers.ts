import type { LogBuffer, LogEntry } from '../application/model';

export class MemoryLogBuffer implements LogBuffer {
  private entries: LogEntry[] = [];
  async update(change: (entries: LogEntry[]) => LogEntry[]) {
    return this.entries = change([...this.entries]);
  }
}
