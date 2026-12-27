// M5.1 – Die Gegenprobe läuft in einer Kopie, damit parallele Tests sauber bleiben.
import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { cpSync, mkdirSync, readdirSync, mkdtempSync, rmSync, symlinkSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join, resolve } from 'node:path';

const cwd = mkdtempSync(join(tmpdir(), 'smartpantry-m5-'));
function check() {
  const { status, error, stdout, stderr } = spawnSync(process.execPath, ['scripts/architecture.mjs'],
    { cwd, encoding: 'utf8' });
  if (error) throw error;
  return { status, message: stdout + stderr };
}
try {
  for (const path of ['.dependency-cruiser.cjs', 'package.json', 'scripts/architecture.mjs',
    'scripts/logging-rules.mjs', 'contracts', 'packages', 'apps/admin/src', 'apps/mobile/index.ts', 'apps/mobile/src']) {
    cpSync(path, join(cwd, path), { recursive: true, filter: source => !source.endsWith('node_modules') });
  }
  const modules = join(cwd, 'node_modules');
  mkdirSync(join(modules, '@smartpantry'), { recursive: true });
  for (const name of readdirSync('node_modules', { withFileTypes: true })) {
    if (name.isDirectory() && name.name !== '@smartpantry') {
      symlinkSync(resolve('node_modules', name.name), join(modules, name.name), 'junction');
    }
  }
  for (const name of ['api', 'design-system', 'logging']) {
    symlinkSync(join(cwd, 'packages', name), join(modules, '@smartpantry', name), 'junction');
  }
  const probe = join(cwd, 'packages/api/forbidden.js');
  writeFileSync(probe, "import '../../apps/mobile/src/App.tsx';\n");
  const broken = check();
  assert.equal(broken.status, 1, broken.message);
  assert.match(broken.message, /shared-to-app packages\/api\/forbidden\.js → apps\/mobile\/src\/App\.tsx/);
  rmSync(probe);
  const restored = check();
  assert.equal(restored.status, 0, restored.message);
  console.log('M5.1 – Import aus der App erkannt, bereinigte Kopie bestanden.');
} finally {
  rmSync(cwd, { recursive: true, force: true });
}
