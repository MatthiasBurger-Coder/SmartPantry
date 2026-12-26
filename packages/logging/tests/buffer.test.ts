import { expect, test, vi } from 'vitest';
import { BufferedLogger } from '../application/BufferedLogger';
import { MemoryLogBuffer } from '../adapters/buffers';
import type { LogEntry } from '../application/model';

test('behält beim Wiederholen die Kennung und entfernt bestätigte Einträge', async () => {
  const send = vi.fn<(batch: LogEntry[]) => Promise<'retry' | 'accepted'>>()
    .mockResolvedValueOnce('retry').mockResolvedValue('accepted');
  const logger = new BufferedLogger('admin', new MemoryLogBuffer(), { send });
  try {
    logger.error('WINDOW_ERROR');
    await logger.flush();
    await logger.flush();
    await logger.flush();
    expect(send).toHaveBeenCalledTimes(2);
    expect(send.mock.calls[0][0]).toHaveLength(1);
    expect(send.mock.calls[1][0]).toEqual(send.mock.calls[0][0]);
  } finally { logger.stop(); }
});

test('entfernt Freitext und fremde Quellen vor dem Versand', async () => {
  const buffer = new MemoryLogBuffer();
  const send = vi.fn();
  const logger = new BufferedLogger('admin', buffer, { send });
  try {
    logger.error('WINDOW_ERROR');
    await buffer.update(([event]) => [
      { ...event, message: 'synthetic' }, { ...event, source: 'mobile' }
    ]);
    await logger.flush();
    expect(send).not.toHaveBeenCalled();
  } finally { logger.stop(); }
});
