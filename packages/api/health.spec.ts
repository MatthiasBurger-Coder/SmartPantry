import { expect, test, vi } from 'vitest';
import contract from '../../contracts/openapi.json';
import { isBackendReady } from './index.js';

const responses = contract.paths['/api/health'].get.responses;
const up = responses[200].content['application/json'].example;
const down = responses[503].content['application/json'].example;

test.each([
  [200, up, true], [200, {}, false], [200, { status: true }, false],
  [200, down, false], [503, up, false], [503, down, false]
] as const)('GET /api/health %i %j', async (status, body, ready) => {
  const request = vi.fn(async () => Response.json(body, { status }));
  expect(await isBackendReady(request)).toBe(ready);
  expect(request).toHaveBeenCalledWith('/api/health', expect.objectContaining({ cache: 'no-store' }));
});

test('GET /api/health – Umbenennung von status ist inkompatibel', async () => {
  const renamed = { state: up.status };
  expect(await isBackendReady(async () => Response.json(renamed))).toBe(false);
  expect(await isBackendReady(async () => Response.json(up))).toBe(true);
});
