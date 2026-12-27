// #39–41. GitHub Actions führt Gruppen parallel aus. Pro Gruppe gilt nur
// das Ergebnis dieses Versuchs für den gewählten Commit.
import { execFileSync } from 'node:child_process';
import { appendFileSync, existsSync, readFileSync, writeFileSync } from 'node:fs';

const shaPattern = /^[a-f0-9]{40}$/;
const focus = client => ['light', 'dark'].map(theme => `focus-${client}-${theme}`);
const storage = ['android-ui-error', 'android-unhandled-rejection',
  'sqlite-upgrade', 'backup-exclusion', 'transfer-exclusion'];

export function plan(mode, files, native = true) {
  if (!['pr', 'full', 'release'].includes(mode)) throw Error('Unbekannter Auslöser');
  const full = mode !== 'pr';
  const release = mode === 'release';
  const changed = regex => files.some(path => regex.test(path));
  const shared = changed(/^packages\/design-system\//);
  const admin = shared || changed(/^apps\/admin\//);
  const mobile = shared || changed(/^apps\/mobile\//);
  const business = changed(/^(apps\/backend\/src\/main\/|packages\/(api|logging)\/|apps\/admin\/src\/status\.js)/);
  // Bei Adapter- und Vertragsänderungen beide Enden testen. Den gemeinsamen
  // Pfad auch bei Änderungen an der Verdrahtung der Clients mitprüfen.
  const both = full || changed(/^(contracts\/|packages\/(logging\/(?!admin\.ts$)|api\/)|apps\/backend\/|e2e\/|compose|\.github\/|scripts\/(ci|logging|windows-bridge)|package(-lock)?\.json)/);
  const logging = [];
  if (both || changed(/^(apps\/admin\/|packages\/logging\/admin\.ts$)/)) logging.push('chromium');
  if (native && (both || changed(/^apps\/mobile\//))) logging.push('android');
  const jobs = ['fast', 'postgres', 'mailpit', 'chromium'];
  const manual = [];
  if (native) jobs.push('android');
  if (full || business) jobs.push('mutation');
  if (release || (mode === 'pr' && admin)) manual.push(...focus('admin'));
  if (release || (mode === 'pr' && mobile)) manual.push(...focus(native || release ? 'android' : 'pwa'));
  if (logging.includes('android')) manual.push(...storage);
  if (release) manual.push('expo-setup', 'pwa-migration', 'chrome', 'windows-wsl',
    'emulator-install', 'offline-start', 'update', 'recovery', 'android-screenshots',
    'talkback-light', 'talkback-dark', 'guide');
  return { mode, jobs, manual, logging, deferred: native ? [] : ['android'] };
}

function validLink(url) {
  if (typeof url !== 'string' || !/^https:\/\/github\.com\/[A-Za-z0-9_.\/#-]+$/.test(url)) return false;
  const { pathname } = new URL(url);
  return /^\/[\w.-]+\/[\w.-]+\/((issues|pull|actions\/runs)\/\d+|blob\/[^/]+\/.+|commit\/[a-f0-9]{40})$/.test(pathname);
}

export function evaluate(scope, sha, attempt, results, proofs, matrixStatus) {
  const failures = [];
  if (!shaPattern.test(sha) || !/^[1-9]\d*-[1-9]\d*$/.test(attempt) || matrixStatus !== 'success') failures.push('Matrix');
  if (scope.mode === 'release' && scope.deferred.length) failures.push('Android-Migration');
  for (const job of scope.jobs) {
    const row = results[job];
    if (row?.job !== job || row.sha !== sha || row.attempt !== attempt ||
        row.status !== 'success' || !Number.isSafeInteger(row.seconds) || row.seconds < 0) failures.push(job);
  }
  for (const name of scope.manual) {
    const proof = proofs?.[name];
    if (proof?.sha !== sha || proof.status !== 'pass' || !validLink(proof.url)) failures.push(name);
  }
  return failures;
}

const env = process.env;
const git = (...args) => execFileSync('git', args, { encoding: 'utf8' }).trimEnd();
// Rohdaten aus fehlerhaften Belegen gehören weder ins Log noch in die Zusammenfassung.
function parseEvidence(value) {
  try { return JSON.parse(value); } catch { return null; }
}
const attempt = `${env.GITHUB_RUN_ID}-${env.GITHUB_RUN_ATTEMPT}`;
const summary = text => appendFileSync(env.GITHUB_STEP_SUMMARY, text + '\n');

function prepare() {
  if (!['pull_request', 'workflow_dispatch', 'schedule'].includes(env.GITHUB_EVENT_NAME)) throw Error('Unbekannter Auslöser');
  const mode = env.GITHUB_EVENT_NAME === 'pull_request' ? 'pr' : env.CANDIDATE ? 'release' : 'full';
  if (env.PROBE && env.PROBE !== 'none') {
    if (env.GITHUB_EVENT_NAME !== 'workflow_dispatch' ||
        env.PROBE !== (mode === 'release' ? 'talkback' : 'screenshot')) {
      throw Error('Gegenprobe passt nicht zum Auslöser');
    }
    summary(`**Gegenprobe · ${env.PROBE}** · Fehlschlag erwartet`);
  }
  const sha = git('rev-parse', 'HEAD');
  if (!shaPattern.test(env.TARGET) || sha !== env.TARGET) throw Error('Vollständiger Commit-Hash erforderlich');
  if (env.CANDIDATE && (env.GITHUB_EVENT_NAME !== 'workflow_dispatch' || sha !== env.CANDIDATE)) throw Error('Kandidat stimmt nicht mit dem Checkout überein');
  if (mode === 'pr' && !shaPattern.test(env.BASE)) throw Error('Basis fehlt');
  const files = mode === 'pr'
    ? git('diff', '--name-only', '--no-renames', '-z', env.BASE + '...' + sha, '--').split('\0') : [];
  // M1–M4 sind integriert. Ein Rückbau darf die Pflichtprüfungen nie deaktivieren.
  const scope = plan(mode, files);
  appendFileSync(env.GITHUB_OUTPUT, `sha=${sha}\nscope=${JSON.stringify(scope)}\n`);
  summary(`### ${mode} · ${sha}\n\nAutomatisch: ${scope.jobs.join(', ')}\n\nManuell: ${scope.manual.join(', ') || '–'}`);
}

function record() {
  const job = env.SUITE;
  const seconds = Math.round(Date.now() / 1000) - Number(env.STARTED);
  const status = env.READY === 'true' ? env.STATUS : 'blocked';
  const row = { job, sha: git('rev-parse', 'HEAD'), attempt, seconds, status };
  writeFileSync(`result-${job}.json`, JSON.stringify(row));
}

function report() {
  const { SHA: sha } = env;
  if (sha !== git('rev-parse', 'HEAD')) throw Error('Falscher Commit für die Auswertung');
  const scope = JSON.parse(env.SCOPE);
  const proofs = parseEvidence(env.PROOFS || '{}');
  if (env.PROBE === 'talkback' && proofs) delete proofs['talkback-dark'];
  const results = {};
  for (const job of scope.jobs) {
    const path = `results/qa-${attempt}-${job}/result-${job}.json`;
    if (existsSync(path)) results[job] = parseEvidence(readFileSync(path, 'utf8'));
  }
  const failures = evaluate(scope, sha, attempt, results, proofs, env.MATRIX_STATUS);
  if (env.PROBE === 'screenshot' && results.chromium?.status !== 'failure') {
    failures.push('Bildabweichung nicht erkannt');
  }
  const link = `${env.GITHUB_SERVER_URL}/${env.GITHUB_REPOSITORY}/actions/runs/${env.GITHUB_RUN_ID}`;
  summary(`### ${scope.mode} · ${sha}\n\n[Einzelläufe und Artefakte](${link}/attempts/${env.GITHUB_RUN_ATTEMPT})\n`);
  if (scope.deferred.length) summary(`Zurückgestellt: ${scope.deferred.join(', ')}\n`);
  summary(`Logging-E2E: ${scope.logging.join(', ') || 'nicht betroffen'}\n`);
  summary('| Pflichtgruppe | Status | Sekunden |\n|---|---|---|');
  for (const job of scope.jobs) {
    const row = results[job];
    const state = ['success', 'failure', 'blocked', 'cancelled', 'skipped'].includes(row?.status) ? row.status : 'fehlt oder ungültig';
    const reason = failures.includes(job) && state === 'success' ? 'ungültiger Beleg' : state;
    summary(`| ${job} | ${reason} | ${Number.isFinite(row?.seconds) ? row.seconds : '–'} |`);
  }
  for (const name of scope.manual) summary(failures.includes(name)
    ? `| ${name} | fehlt oder ungültig | – |` : `| ${name} | [manuell](${proofs[name].url}) | – |`);
  if (failures.length) {
    summary('\n**Gesperrt** · ' + failures.join(', '));
    throw Error('Gesperrt · ' + failures.join(', '));
  }
  if (scope.mode === 'release') summary('**Release-Probelauf bestanden.** Keine Veröffentlichung und kein Deployment.');
}

if (import.meta.main) {
  const action = { prepare, record, report }[process.argv[2]];
  if (!action) throw Error('prepare, record oder report angeben');
  action();
}
