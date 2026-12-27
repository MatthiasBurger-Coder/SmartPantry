import { sanitize, type LogBuffer, type Pending } from '@smartpantry/logging';
import type { SQLiteDatabase } from 'expo-sqlite';

// Eine Verbindung je Puffer. Ein Datensatz bildet die begrenzte FIFO samt Versuchszählern ab.
export class SQLiteLogBuffer implements LogBuffer {
  private queue = Promise.resolve();
  private memory: Pending[] = [];
  private database?: SQLiteDatabase;
  private retryAt = 0;
  private loaded = false;

  constructor(private open: () => Promise<SQLiteDatabase>, private now = Date.now, private capacity = 500, private maxAge = 86400000) {}

  transact<T>(change: (rows: Pending[]) => T): Promise<T> {
    const operation = this.queue.then(() => this.apply(change));
    this.queue = operation.then(() => {}, () => {});
    return operation;
  }

  private eligible(rows: Pending[]) {
    const now = this.now();
    return rows.flatMap(row => {
      const event = row?.event && sanitize(row.event, 'MOBILE');
      if (!event || !Number.isSafeInteger(row.insertedAt) || row.insertedAt < 0 ||
          now >= row.insertedAt + this.maxAge || !Number.isSafeInteger(row.attempts) ||
          row.attempts < 0 || row.attempts > 3 || !Number.isSafeInteger(row.retryAt) || row.retryAt < 0)
        return [];
      return [{ event, insertedAt: row.insertedAt, attempts: row.attempts, retryAt: row.retryAt }];
    }).slice(-this.capacity);
  }

  private async apply<T>(change: (rows: Pending[]) => T) {
    let next: Pending[] | undefined;
    let result!: T;
    const mutate = (rows: Pending[]) => {
      const safe = this.eligible(rows);
      result = change(safe);
      next = this.eligible(safe);
    };
    if (this.now() >= this.retryAt) {
      let changing = false;
      try {
        const db = this.database ??= await this.open();
        await db.withExclusiveTransactionAsync(async tx => {
          await tx.execAsync('CREATE TABLE IF NOT EXISTS queue (id INTEGER PRIMARY KEY, version INTEGER, data TEXT)');
          const saved = await tx.getFirstAsync<{ version: number; data: string }>('SELECT version,data FROM queue WHERE id=1');
          let rows: Pending[] = [];
          if (saved?.version === 1) {
            try {
              const data = JSON.parse(saved.data);
              if (Array.isArray(data)) rows = data;
            } catch { /* Beschädigte Version verwerfen. */ }
          }
          // Nach Schreibfehlern ist die RAM-Kopie neuer, einschließlich bestätigter Löschungen.
          // Nach einem ersten Öffnungsfehler liegen ältere Einträge nur auf der Platte.
          const current = this.retryAt && this.loaded ? this.memory :
            this.loaded ? rows : [...rows, ...this.memory];
          changing = true;
          mutate(current);
          this.loaded = true;
          changing = false;
          await tx.runAsync('INSERT OR REPLACE INTO queue VALUES (1,1,?)', JSON.stringify(next));
        });
        this.retryAt = 0;
      } catch (error) {
        if (changing) throw error;
        this.retryAt = this.now() + 30000;
        await this.database?.closeAsync().catch(() => {});
        this.database = undefined;
      }
    }
    // Ein Commitfehler darf das Callback nicht doppelt ausführen.
    if (!next) mutate(this.memory);
    this.memory = next!;
    return result;
  }
}
