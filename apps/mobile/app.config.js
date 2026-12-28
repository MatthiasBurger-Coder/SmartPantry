const { withAndroidManifest, withDangerousMod } = require('expo/config-plugins');
const fs = require('node:fs/promises');
const path = require('node:path');

module.exports = ({ config }) => {
  const versionCode = Number(process.env.SMARTPANTRY_BUILD ?? 3);
  if (!Number.isSafeInteger(versionCode) || versionCode < 1) throw Error('Ungültige Buildnummer');
  const local = process.env.EXPO_PUBLIC_LOCAL_TEST === '1';
  config.version = '0.1.' + versionCode;
  config.android.versionCode = versionCode;
  config.updates = { enabled: false };
  config = withAndroidManifest(config, mod => {
    const app = mod.modResults.manifest.application[0].$;
    app['android:fullBackupContent'] = '@xml/pantry_backup';
    app['android:dataExtractionRules'] = '@xml/pantry_extraction';
    if (local) app['android:networkSecurityConfig'] = '@xml/pantry_loopback';
    else delete app['android:networkSecurityConfig'];
    return mod;
  });
  return withDangerousMod(config, ['android', async mod => {
    const directory = path.join(mod.modRequest.platformProjectRoot, 'app/src/main/res/xml');
    await fs.mkdir(directory, { recursive: true });
    if (local) await fs.writeFile(path.join(directory, 'pantry_loopback.xml'),
      '<network-security-config><base-config cleartextTrafficPermitted="false"/>' +
      '<domain-config cleartextTrafficPermitted="true"><domain includeSubdomains="false">127.0.0.1</domain>' +
      '<domain includeSubdomains="false">localhost</domain></domain-config></network-security-config>');
    const exclude = '<exclude domain="file" path="SQLite/telemetry"/><exclude domain="file" path="SQLite/shopping"/><exclude domain="sharedpref" path="SecureStore.xml"/>';
    await fs.writeFile(path.join(directory, 'pantry_backup.xml'), '<full-backup-content>' + exclude + '</full-backup-content>');
    await fs.writeFile(path.join(directory, 'pantry_extraction.xml'),
      '<data-extraction-rules><cloud-backup>' + exclude + '</cloud-backup><device-transfer>' +
      exclude + '</device-transfer></data-extraction-rules>');
    return mod;
  }]);
};
