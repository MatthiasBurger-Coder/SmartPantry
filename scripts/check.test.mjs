import assert from 'node:assert/strict';
import { test } from 'node:test';
import { runChecks, selectChecks } from './check.mjs';

const common = ['test:node', 'test:architecture'];
const web = ['test:web'];
const native = ['typecheck:android', 'test:android'];
const shared = [...common, 'test:shared', ...web, ...native];
const all = [...shared, 'test:backend'];

test('QA-38-1 · App-Grenzen, gemeinsame Pakete und sichere Rückfallauswahl', () => {
  assert.deepEqual(selectChecks(['apps/admin/a']), [...common, ...web]);
  assert.deepEqual(selectChecks(['apps/mobile/a']), [...common, ...native]);
  assert.deepEqual(selectChecks(['apps/backend/a']), [...common, 'test:backend']);
  assert.deepEqual(selectChecks(['packages/api/a', 'packages/design-system/b']), shared);
  assert.deepEqual(selectChecks(['apps/admin/a', 'apps/mobile/b']), [...common, ...web, ...native]);
  for (const files of [[], ['unknown'], ['contracts/schema'], ['apps/mobile/a', 'unknown']]) {
    assert.deepEqual(selectChecks(files).sort(), [...all].sort());
  }
});

test('QA-38-2 · Eine leere Prüfliste ist ein Fehler', () => {
  assert.throws(() => runChecks([]), /Leere Prüfauswahl/);
});
