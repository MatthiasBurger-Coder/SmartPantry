import ts from 'typescript';

const core = 'packages/logging/index.ts';
const bootstrap = /^apps\/(admin|mobile)\/src\/LoggerProvider\.(jsx|tsx)$/;
const adapter = /^(packages\/logging\/(admin|http)\.ts|apps\/mobile\/src\/SQLiteLogBuffer.ts)$/;
const globals = new Set(['window','document','localStorage','sessionStorage','indexedDB','navigator','fetch']);

export function checkLogging(modules, source) {
  const graph = new Map(modules.map(m => [m.source, m.dependencies]));
  const errors = [];
  for (const root of ['apps/admin/src/main.jsx', 'apps/mobile/index.ts', core]) {
    if (!graph.has(root)) throw Error('Prüfumfang fehlt – ' + root);
    const visited = new Set();
    function visit(from, path) {
      if (visited.has(from)) return;
      visited.add(from);
      for (const dep of graph.get(from) ?? []) {
        const to = dep.resolved || dep.module;
        const chain = [...path, to];
        const platformLeak = root.startsWith('apps/admin')
          ? /^(react-native|expo(?:-|$))/.test(dep.module) || to.includes('SQLiteLogBuffer')
          : /^react-dom(\/|$)/.test(dep.module) || to === 'packages/logging/admin.ts';
        if (from === core || platformLeak || (adapter.test(to) && !bootstrap.test(from)
            && from !== 'packages/logging/admin.ts')) errors.push(chain.join(' → '));
        else visit(to, chain);
      }
    }
    visit(root, [root]);
  }
  function inspect(node) {
    if (ts.isIdentifier(node) && globals.has(node.text)
        || ts.isStringLiteral(node) && ts.isElementAccessExpression(node.parent) && globals.has(node.text))
      errors.push(core + ' → ' + node.text);
    ts.forEachChild(node, inspect);
  }
  inspect(ts.createSourceFile(core, source, ts.ScriptTarget.Latest, true));
  return errors;
}
