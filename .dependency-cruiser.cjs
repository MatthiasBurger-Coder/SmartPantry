module.exports = {
  forbidden: [
    { name: 'frameworkfreier-kern', from: { path: '/(application|domain)/' },
      to: { path: '(^|/)(node_modules|adapters|createLogger)(/|[.]|$)|^(react|idb)' } },
    { name: 'adapter-nur-am-einstieg', from: { path: '^apps/(admin|mobile)/src/', pathNot: '/main.jsx$' },
      to: { path: 'logging/(createLogger|adapters/(buffers|http))' } },
    { name: 'shared-to-app', from: { path: '^packages/' }, to: { path: '^apps/' } },
    { name: 'admin-to-mobile', from: { path: '^apps/admin/' }, to: { path: '^apps/mobile/' } },
    { name: 'mobile-to-admin', from: { path: '^apps/mobile/' }, to: { path: '^apps/admin/' } },
    { name: 'public-api', from: { path: '^apps/' },
      to: { path: '^packages/', pathNot: '^packages/(logging/(createLogger.ts|adapters/react.tsx)|api/index.js|design-system/(index.css|native.json))$' } },
    { name: 'unresolved', from: {}, to: { couldNotResolve: true } }
  ].map(rule => ({ ...rule, severity: 'error' })),
  options: {
    doNotFollow: { path: 'node_modules' },
    enhancedResolveOptions: {
      exportsFields: ['exports'],
      conditionNames: ['react-native', 'import', 'default'],
      extensions: ['.android.tsx', '.native.tsx', '.tsx', '.android.ts', '.native.ts', '.ts', '.jsx', '.js', '.json', '.css']
    }
  }
};
