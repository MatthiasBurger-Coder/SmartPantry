import { BufferedLogger } from './application/BufferedLogger';
import { type Source } from './application/model';
import { MemoryLogBuffer } from './adapters/buffers';
import { loggedFetch, HttpLogTransport } from './adapters/http';

export function createLogger(source: Source) {
  const buffer = new MemoryLogBuffer();
  const logger = new BufferedLogger(source, buffer, new HttpLogTransport(), 100, () => navigator.onLine);
  const resume = () => void logger.flush();
  window.addEventListener('online', resume);
  resume();
  return {
    logger, request: loggedFetch(logger),
    dispose() {
      window.removeEventListener('online', resume);
      logger.stop();
    }
  };
}
