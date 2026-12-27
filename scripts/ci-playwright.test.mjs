import assert from 'node:assert/strict';
import { test } from 'node:test';
import RequiredTests from './ci-playwright.mjs';

test('QA-39-2 · Fehlende, übersprungene und erwartete Fehler sperren auch neben grünen Tests', t => {
  t.mock.method(console, 'error', () => {});
  const reporter = new RequiredTests();
  const passed = { expectedStatus: 'passed', results: [{ status: 'passed' }] };
  for (const tests of [[], [passed, { ...passed, results: [] }],
    [passed, { ...passed, results: [{ status: 'skipped' }] }],
    [passed, { expectedStatus: 'failed', results: [{ status: 'failed' }] }]]) {
    reporter.onBegin({}, { allTests: () => tests });
    assert.equal(reporter.onEnd().status, 'failed');
  }
  reporter.onBegin({}, { allTests: () => [passed] });
  assert.equal(reporter.onEnd(), undefined);
});
