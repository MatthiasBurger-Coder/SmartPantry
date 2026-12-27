import { defineConfig } from 'vitest/config';

export default defineConfig({
  test: {
    include: ['apps/admin/src/**/*.spec.{js,jsx}', 'packages/**/*.spec.ts'],
    coverage: {
      provider: 'v8',
      include: ['apps/admin/src/**/*.{js,jsx}', 'packages/**/*.{js,ts}'],
      exclude: ['**/*.{test,spec}.*', '**/*.d.ts', '**/generated/**', '**/node_modules/**'],
      reporter: ['text', 'json-summary', 'html']
    }
  }
});
