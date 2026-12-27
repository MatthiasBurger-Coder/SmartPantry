import { execFileSync, spawnSync } from 'node:child_process';

const web = ['test:web'];
const native = ['typecheck:android', 'test:android'];
const shared = ['test:shared', ...web, ...native];
const all = [...shared, 'test:backend'];

export function selectChecks(files) {
  const checks = new Set(['test:node', 'test:architecture']);
  for (const file of files) {
    const scope = file.startsWith('apps/admin/') ? web
      : file.startsWith('apps/mobile/') ? native
      : file.startsWith('apps/backend/') ? ['test:backend']
      : file.startsWith('packages/') ? shared : all;
    for (const check of scope) checks.add(check);
  }
  return files.length ? [...checks] : [...checks, ...all];
}

function changedFiles(base) {
  const git = (...args) => execFileSync('git', args, { encoding: 'utf8' });
  if (base && !/^[0-9a-f]{40}$/.test(base)) throw Error('Ungültiger Basis-Commit');
  if (base && (/^0+$/.test(base) || spawnSync('git', ['cat-file', '-e', base]).status !== 0)) {
    console.log('Push ohne verfügbare Basis – alle Prüfungen');
    return [];
  }
  // Beide Seiten einer Umbenennung und lokal auch neue Dateien berücksichtigen.
  return (git('diff', '--no-renames', '--name-only', '-z', base || 'HEAD', '--') +
    git('ls-files', '--others', '--exclude-standard', '-z')).split('\0').filter(Boolean);
}

export function runChecks(checks) {
  if (!checks.length) throw Error('Leere Prüfauswahl');
  const failed = [];
  for (const check of checks) {
    console.log('\n▶ npm run ' + check);
    const result = spawnSync('npm', ['run', check], {
      stdio: check === 'test:node' ? ['inherit', 'pipe', 'inherit'] : 'inherit',
      encoding: 'utf8'
    });
    if (result.stdout) process.stdout.write(result.stdout);
    // node --test beendet auch einen Lauf mit null Tests erfolgreich.
    const empty = check === 'test:node' && !/^(?:ℹ|#) pass [1-9]/m.test(result.stdout);
    if (result.status !== 0 || empty) failed.push(check);
  }
  if (failed.length) throw Error('Fehlgeschlagen oder ohne Tests: ' + failed.join(', '));
  console.log(checks.length + ' Prüfungen bestanden');
}

if (import.meta.main) {
  const base = process.argv[2];
  runChecks(selectChecks(base === '--all' ? [] : changedFiles(base)));
}
