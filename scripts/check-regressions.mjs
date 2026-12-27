// QA-38 – Fehler nur in temporären Dateien erzeugen.
import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';

function run(args, cwd = process.cwd()) {
  const result = spawnSync(process.execPath, args, { cwd, encoding: 'utf8' });
  if (result.error) throw result.error;
  return { code: result.status, log: result.stdout + result.stderr };
}

const dir = mkdtempSync(join(tmpdir(), 'qa38-'));
try {
  const check = new URL('./check.mjs', import.meta.url);
  const args = ['--input-type=module', '-e', `import { runChecks } from '${check}'; runChecks(['test:node'])`];
  writeFileSync(join(dir, 'package.json'), JSON.stringify({ scripts: { 'test:node': 'node --test' } }));
  const file = join(dir, 'fixture.test.mjs');
  for (const expected of [2, null, 1]) {
    if (expected === null) rmSync(file);
    else writeFileSync(file, `import test from 'node:test'; import assert from 'node:assert/strict';
      test('Gegenprobe', () => assert.equal(1, ${expected}));`);
    const { code, log } = run(args, dir);
    assert.equal(code, expected === 1 ? 0 : 1, log);
    assert.match(log, expected === 2 ? /ERR_ASSERTION/ : expected === null ? /pass 0/ : /pass 1/, log);
    console.log(`Node-Gegenprobe ${expected === null ? 'ohne Tests' : '1 == ' + expected} – Exit ${code}`);
  }
} finally {
  rmSync(dir, { recursive: true, force: true });
}

const fixture = mkdtempSync('apps/mobile/src/qa38-');
try {
  const file = join(fixture, 'Probe.tsx');
  writeFileSync(file, `import { Connection } from '../Connection';
    export const probe = <Connection request={undefined} demo="falsch" />;`);
  const { code, log } = run(['node_modules/typescript/bin/tsc', '--noEmit', '-p', 'apps/mobile']);
  assert.notEqual(code, 0, log);
  assert.match(log, /Probe\.tsx.*TS2322/, log);
  console.log('Falscher Prop-Typ erkannt – TS2322');
} finally {
  rmSync(fixture, { recursive: true, force: true });
}
