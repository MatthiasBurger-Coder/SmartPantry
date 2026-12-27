import assert from 'node:assert/strict';
import { execFileSync, spawnSync } from 'node:child_process';
import { mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { test } from 'node:test';
import { evaluate, plan } from './ci.mjs';

const revision = 'a'.repeat(40);
const previous = 'b'.repeat(40);
const attempt = '42-2';
const url = 'https://github.com/example/project/issues/48#issuecomment-1';

if (process.platform === 'linux') {
  test('QA-39/40 · Android-Werkzeuge außerhalb des Suchpfads finden, fehlendes SDK sperren', t => {
    const sdk = mkdtempSync(join(tmpdir(), 'Android SDK '));
    t.after(() => rmSync(sdk, { recursive: true, force: true }));
    const bin = join(sdk, 'cmdline-tools/latest/bin');
    const path = join(sdk, 'path');
    const run = () => spawnSync('bash', ['scripts/ci-android-sdk.sh'], {
      env: { ANDROID_HOME: sdk, GITHUB_PATH: path, PATH: '/usr/bin:/bin' }, encoding: 'utf8'
    });
    assert.equal(run().status, 1);
    mkdirSync(bin, { recursive: true });
    writeFileSync(join(bin, 'sdkmanager'), '#!/bin/sh\necho "$@"\n', { mode: 0o755 });
    const result = run();
    assert.equal(result.status, 0, result.stderr);
    assert.match(result.stdout, /platforms;android-37\.0 .*ndk;27\.1\.12297006/);
    assert.deepEqual(readFileSync(path, 'utf8').trim().split('\n'), [bin, join(sdk, 'platform-tools')]);
  });
}

function fixture(scope, sha = revision) {
  const results = Object.fromEntries(scope.jobs.map(job => [job,
    { job, sha, attempt, status: 'success', seconds: 12 }]));
  const proofs = Object.fromEntries(scope.manual.map(name => [name, { sha, status: 'pass', url }]));
  return { results, proofs, check: (status = 'success') => evaluate(scope, sha, attempt, results, proofs, status) };
}

test('QA-39-1 · Nur neue native Prüfungen bleiben vor der Integration zurückgestellt', () => {
  const before = plan('pr', ['apps/mobile/src/view.ts'], false);
  assert.deepEqual(before.jobs, ['fast', 'postgres', 'mailpit', 'chromium']);
  assert.deepEqual(before.deferred, ['android']);
  assert.deepEqual(before.manual, ['focus-pwa-light', 'focus-pwa-dark']);
  assert.deepEqual(fixture(before).check(), []);
  const after = plan('pr', ['README.md']);
  assert.deepEqual(after.jobs, [...before.jobs, 'android']);
  assert.deepEqual(after.deferred, []);
  assert.deepEqual(after.logging, []);
});

test('QA-39-2 · Jeder fehlende, fremde, veraltete oder rote Pflichtlauf sperrt einzeln', () => {
  const { results, check } = fixture(plan('pr', ['apps/backend/src/main/Registration.java']));
  for (const [job, good] of Object.entries(results)) {
    delete results[job];
    assert.deepEqual(check(), [job]);
    for (const fault of [{ sha: previous }, { attempt: '42-1' }, { job: 'other' }, { seconds: -1 },
      ...['failure', 'blocked', 'skipped', 'cancelled'].map(status => ({ status }))]) {
      results[job] = { ...good, ...fault };
      assert.deepEqual(check(), [job]);
    }
    results[job] = good;
    assert.deepEqual(check(), []);
  }
  assert.deepEqual(check('failure'), ['Matrix']);
});

test('QA-39-3 · Fokus je Oberfläche, Fachänderung mit Mutation, Messwerte ohne Sperre', () => {
  const focus = path => plan('pr', [path]).manual.filter(name => name.startsWith('focus-'));
  const admin = ['focus-admin-light', 'focus-admin-dark'];
  const mobile = ['focus-android-light', 'focus-android-dark'];
  assert.deepEqual(focus('apps/admin/src/style.css'), admin);
  assert.deepEqual(focus('apps/mobile/src/App.tsx'), mobile);
  assert.deepEqual(focus('packages/design-system/native.json'), [...admin, ...mobile]);
  assert.ok(!plan('pr', ['apps/admin/src/Administration.jsx']).jobs.includes('mutation'));
  const file = 'apps/backend/src/main/java/RegistrationService.java';
  assert.deepEqual(focus(file), []);
  const { results, check } = fixture(plan('pr', [file]));
  results.mutation.score = 10;
  assert.deepEqual(check(), []);
});

test('QA-39-4 · Chromium ersetzt weder Android noch dessen Fokus- und Logging-Nachweise', () => {
  const web = plan('pr', ['apps/admin/src/LoggerProvider.jsx']);
  assert.deepEqual(web.logging, ['chromium']);
  assert.ok(!web.manual.includes('sqlite-upgrade'));
  assert.deepEqual(plan('pr', ['packages/logging/admin.ts']).logging, ['chromium']);
  const buffer = plan('pr', ['apps/mobile/src/SQLiteLogBuffer.ts']);
  assert.deepEqual(buffer.logging, ['android']);
  assert.ok(buffer.manual.includes('sqlite-upgrade'));
  for (const mode of ['full', 'release']) {
    assert.deepEqual(plan(mode, []).logging, ['chromium', 'android']);
  }
  for (const file of ['contracts/openapi.yaml', 'packages/logging/http.ts', 'packages/api/index.js']) {
    const scope = plan('pr', [file]);
    assert.deepEqual(scope.logging, ['chromium', 'android']);
    assert.ok(scope.jobs.includes('chromium') && scope.jobs.includes('android'));
  }
  const { results, proofs, check } = fixture(plan('pr', ['apps/mobile/src/App.tsx']));
  results.android = results.chromium;
  delete proofs['focus-android-light'];
  assert.deepEqual(check(), ['android', 'focus-android-light']);
});

test('QA-40-3 · Kein Emulator trotz bestandenem Weblauf', () => {
  const { results, check } = fixture(plan('full', []));
  results.android.status = 'blocked';
  assert.deepEqual(check(), ['android']);
  assert.deepEqual(plan('full', [], false).deferred, ['android']);
});

test('QA-41-1/4 · Jeder einzelne Beleg muss für genau diesen Commit vorliegen', () => {
  const { proofs, check } = fixture(plan('release', []));
  for (const name of ['focus-admin-light', 'focus-admin-dark', 'focus-android-light', 'focus-android-dark',
    'android-ui-error', 'android-unhandled-rejection', 'sqlite-upgrade', 'backup-exclusion', 'transfer-exclusion',
    'expo-setup', 'pwa-migration', 'chrome', 'windows-wsl', 'emulator-install', 'offline-start',
    'update', 'recovery', 'android-screenshots', 'talkback-light', 'talkback-dark', 'guide']) {
    const good = proofs[name];
    delete proofs[name];
    assert.deepEqual(check(), [name]);
    for (const fault of [{ sha: previous }, { status: 'blocked' }, { url: 'https://example.org/' }, { url: url + ')(' }]) {
      proofs[name] = { ...good, ...fault };
      assert.deepEqual(check(), [name]);
    }
    proofs[name] = good;
    assert.deepEqual(check(), []);
  }
});

test('QA-41-2 · Auch mit grüner Matrix sperren fehlende Migration oder Android-Ergebnisse', () => {
  assert.deepEqual(fixture(plan('release', [], false)).check(), ['Android-Migration']);
  const { results, check } = fixture(plan('release', []));
  delete results.android;
  assert.deepEqual(check(), ['android']);
});

// CLI mit isoliertem, synthetischem HEAD und Actions-Dateien.
function runner(t) {
  const cwd = mkdtempSync(join(tmpdir(), 'smartpantry-ci-'));
  t.after(() => rmSync(cwd, { recursive: true, force: true }));
  const sha = revision;
  const gitDir = join(cwd, 'fixture.git');
  execFileSync('git', ['init', '--bare', '--quiet', '--object-format=sha1', gitDir]);
  writeFileSync(join(gitDir, 'HEAD'), sha + '\n');
  const output = join(cwd, 'output');
  const summary = join(cwd, 'summary');
  function run(action, vars, expected = 0) {
    writeFileSync(output, '');
    writeFileSync(summary, '');
    const { status, stderr } = spawnSync(process.execPath, [join(import.meta.dirname, 'ci.mjs'), action], {
      cwd, encoding: 'utf8',
      env: { ...process.env, GIT_DIR: gitDir, TARGET: sha, SHA: sha, CANDIDATE: '', PROBE: '',
        GITHUB_RUN_ID: '42', GITHUB_RUN_ATTEMPT: '2', GITHUB_OUTPUT: output, GITHUB_STEP_SUMMARY: summary,
        GITHUB_SERVER_URL: 'https://github.com', GITHUB_REPOSITORY: 'example/project', ...vars }
    });
    assert.equal(status, expected, stderr);
    assert.doesNotMatch(stderr, /SYNTHETIC_MARKER/);
    return readFileSync(summary, 'utf8');
  }
  return { cwd, sha, run, output: () => readFileSync(output, 'utf8') };
}

test('QA-40-1/41-1 · Beide Auslöser planen identisch, Release verlangt den exakten Hash', t => {
  const { run, sha, output } = runner(t);
  const dispatch = { GITHUB_EVENT_NAME: 'workflow_dispatch' };
  run('prepare', { GITHUB_EVENT_NAME: 'schedule' });
  const nightly = output();
  run('prepare', dispatch);
  assert.equal(output(), nightly);
  assert.ok(nightly.includes(JSON.stringify(plan('full', []))));
  run('prepare', { ...dispatch, CANDIDATE: previous }, 1);
  run('prepare', { ...dispatch, PROBE: 'talkback' }, 1);
  run('prepare', { ...dispatch, PROBE: 'screenshot', CANDIDATE: sha }, 1);
  run('prepare', { ...dispatch, PROBE: 'screenshot' });
  run('prepare', { ...dispatch, PROBE: 'talkback', CANDIDATE: sha });
  run('prepare', { ...dispatch, CANDIDATE: 'main', TARGET: 'main' }, 1);
  run('prepare', { ...dispatch, CANDIDATE: sha });
  assert.deepEqual(plan('release', []).jobs, plan('full', []).jobs);
  assert.ok(output().includes(JSON.stringify(plan('release', []))));
});

test('QA-40-2/41-3 · Bericht nennt Ausfälle, behält andere Ergebnisse und meldet nur die Probe', t => {
  const { cwd, sha, run } = runner(t);
  const scope = plan('release', []);
  const { results, proofs } = fixture(scope, sha);
  const vars = { SCOPE: JSON.stringify(scope), PROOFS: JSON.stringify(proofs), MATRIX_STATUS: 'success' };
  const path = job => join(cwd, 'results', 'qa-' + attempt + '-' + job, 'result-' + job + '.json');
  for (const job of scope.jobs) {
    mkdirSync(join(cwd, 'results', 'qa-' + attempt + '-' + job), { recursive: true });
    writeFileSync(path(job), JSON.stringify(results[job]));
  }
  run('record', { READY: 'false', STATUS: 'success', SUITE: 'android', STARTED: String(Math.floor(Date.now()/1000)) });
  assert.equal(JSON.parse(readFileSync(join(cwd, 'result-android.json'))).status, 'blocked');
  writeFileSync(path('chromium'), JSON.stringify({ ...results.chromium, status: 'failure' }));
  const failed = run('report', { ...vars, MATRIX_STATUS: 'failure' }, 1);
  assert.ok(failed.includes(sha));
  assert.match(failed, /chromium \| failure \| 12/);
  assert.match(failed, /android \| success \| 12/);
  assert.match(failed, /actions\/runs\/42\/attempts\/2/);
  writeFileSync(path('chromium'), 'SYNTHETIC_MARKER');
  assert.doesNotMatch(run('report', { ...vars, PROOFS: 'SYNTHETIC_MARKER' }, 1), /SYNTHETIC_MARKER/);
  writeFileSync(path('chromium'), JSON.stringify(results.chromium));
  assert.match(run('report', { ...vars, PROBE: 'talkback' }, 1), /Gesperrt.*talkback-dark/);
  assert.match(run('report', { ...vars, PROBE: 'screenshot' }, 1), /Bildabweichung nicht erkannt/);
  assert.match(run('report', vars), /Release-Probelauf bestanden/);
});
