import { cruise } from 'dependency-cruiser';
import rules from '../.dependency-cruiser.cjs';

const roots = ['packages/logging', 'apps/admin/src', 'apps/mobile/index.ts', 'apps/mobile/src', 'packages/api', 'packages/design-system'];
const { output } = await cruise(roots, { ...rules.options, validate: true, ruleSet: rules, outputType: 'json' });
const { modules, summary } = JSON.parse(output);
for (const path of ['packages/logging/createLogger.ts', 'apps/admin/src/main.jsx', 'apps/mobile/index.ts', 'apps/mobile/src/App.tsx',
  'apps/mobile/src/Connection.tsx', 'packages/api/index.js', 'packages/design-system/native.json']) {
  if (!modules.some(module => module.source === path)) throw Error('Prüfumfang fehlt – ' + path);
  console.log(path);
}
for (const { rule, from, to } of summary.violations) {
  console.error(rule.name, from, '→', to);
  process.exitCode = 1;
}
