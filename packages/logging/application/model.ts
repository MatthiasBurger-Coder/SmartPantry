export const codes = ['HTTP_FAILURE', 'RENDER_FAILURE', 'WINDOW_ERROR', 'UNHANDLED_REJECTION'] as const;
export type Code = typeof codes[number];
export type Source = 'admin' | 'mobile';
export interface LogEntry {
  schemaVersion: 1;
  eventId: string;
  source: Source;
  level: 'ERROR';
  timestamp: string;
  eventCode: Code;
  correlationId?: string;
}
export interface AppLogger {
  error(code: Code, correlationId?: string): void;
}
export interface LogBuffer {
  update(change: (entries: LogEntry[]) => LogEntry[]): Promise<LogEntry[]>;
}
export interface LogTransport {
  send(batch: LogEntry[]): Promise<'accepted' | 'discard' | 'retry'>;
}

export const uuid = /^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/;
const fields = ['schemaVersion', 'eventId', 'source', 'level', 'timestamp', 'eventCode', 'correlationId'];

export function valid(e: LogEntry, source: Source) {
  return e && Object.keys(e).every(k => fields.includes(k)) && e.schemaVersion === 1 &&
    typeof e.eventId === 'string' && uuid.test(e.eventId) && e.source === source &&
    e.level === 'ERROR' && codes.includes(e.eventCode) &&
    typeof e.timestamp === 'string' && Number.isFinite(Date.parse(e.timestamp)) &&
    new Date(e.timestamp).toISOString() === e.timestamp &&
    (e.correlationId === undefined || (typeof e.correlationId === 'string' && uuid.test(e.correlationId)));
}
