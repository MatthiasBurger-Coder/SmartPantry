import { readFileSync } from 'node:fs';
import { checkLogging } from './logging-rules.mjs';
import { cruise } from 'dependency-cruiser';
import rules from '../.dependency-cruiser.cjs';

const roots = ['apps/admin/src', 'apps/mobile/index.ts', 'apps/mobile/src', 'packages/api', 'packages/design-system', 'packages/logging'];
const { output } = await cruise(roots, { ...rules.options, validate: true, ruleSet: rules, outputType: 'json' });
const { modules, summary } = JSON.parse(output);
for (const path of ['apps/admin/src/main.jsx', 'apps/mobile/index.ts', 'apps/mobile/src/App.tsx',
  'apps/mobile/src/Connection.tsx', 'packages/api/index.js', 'packages/logging/index.ts', 'packages/design-system/native.json',
  'packages/design-system/overview.ts']) {
  if (!modules.some(module => module.source === path)) throw Error('Prüfumfang fehlt – ' + path);
  console.log(path);
}
for (const { rule, from, to } of summary.violations) {
  console.error(rule.name, from, '→', to);
  process.exitCode = 1;
}
for (const error of checkLogging(modules, readFileSync('packages/logging/index.ts', 'utf8'))) {
  console.error(error);
  process.exitCode = 1;
}
