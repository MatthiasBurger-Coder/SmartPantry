module.exports = {
  forbidden: [
    { name: 'shared-to-app', from: { path: '^packages/' }, to: { path: '^apps/' } },
    { name: 'admin-to-mobile', from: { path: '^apps/admin/' }, to: { path: '^apps/mobile/' } },
    { name: 'mobile-to-admin', from: { path: '^apps/mobile/' }, to: { path: '^apps/admin/' } },
    { name: 'public-api', from: { path: '^apps/' },
      to: { path: '^packages/', pathNot: '^packages/(api/index.js|logging/(index|http|admin).ts|design-system/(index.css|native.json|overview.ts))$' } },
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
