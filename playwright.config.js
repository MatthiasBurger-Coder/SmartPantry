import { defineConfig } from '@playwright/test';

export default defineConfig({
  testDir: './e2e',
  updateSnapshots: 'none',
  timeout: 900_000,
  workers: 1,
  use: { browserName: 'chromium', baseURL: 'http://127.0.0.1:25174' },
  webServer: {
    command: 'npm start -w @smartpantry/admin -- --host 127.0.0.1 --port 25174',
    url: 'http://127.0.0.1:25174',
    env: { SMARTPANTRY_API_TARGET: 'http://127.0.0.1:28081' }
  }
});
