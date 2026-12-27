import test from 'node:test';
import assert from 'node:assert/strict';
import { checkLogging } from './logging-rules.mjs';
const web = 'apps/admin/src/main.jsx';
const mobile = 'apps/mobile/index.ts';
const core = 'packages/logging/index.ts';
const barrel = 'packages/api/index.js';
const moduleAt = (source, ...deps) => ({ source, dependencies: deps.map(module => ({module})) });
const roots = [moduleAt(web, barrel), moduleAt(mobile, barrel), moduleAt(core)];

test('LOG-13 · Plattformgrenzen über Reexport und Prüfumfang', () => {
  assert.deepEqual(checkLogging(roots, ''), []);
  for (const [root, target] of [[web,'expo-sqlite'],[mobile,'react-dom']]) {
    assert.deepEqual(checkLogging([...roots,moduleAt(barrel,target)], ''), [[root,barrel,target].join(' → ')]);
  }
  assert.throws(() => checkLogging(roots.filter(m => m.source !== mobile), ''), /mobile/);
});

test('LOG-13 · Globale Zugriffe, Kernimporte und Verdrahtung', () => {
  for (const name of ['window','navigator','indexedDB','fetch','localStorage'])
    assert.deepEqual(checkLogging(roots, 'globalThis.' + name), [core + ' → ' + name]);
  for (const dep of ['react','react-native','expo-sqlite','SQLiteLogBuffer','HttpLogTransport'])
    assert.deepEqual(checkLogging([...roots,moduleAt(core,dep)], ''), [core + ' → ' + dep]);
  for (const name of ['LoggerProvider','UseCase']) {
    const source = 'apps/admin/src/' + name + '.jsx';
    assert.equal(checkLogging([...roots,moduleAt(web,source),moduleAt(source,'packages/logging/admin.ts')], '').length,
      name === 'LoggerProvider' ? 0 : 1);
  }
});
