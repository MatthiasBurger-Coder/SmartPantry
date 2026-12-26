module.exports = {
  preset: 'jest-expo/android',
  testTimeout: 20000,
  // Der hochgezogene Test-Renderer muss dieselbe React-Instanz wie die App nutzen.
  moduleNameMapper: { '^react$': require.resolve('react') }
};
