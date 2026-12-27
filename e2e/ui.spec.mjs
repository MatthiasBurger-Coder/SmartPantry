import { writeFile } from 'node:fs/promises';
import { test, expect } from '@playwright/test';
import AxeBuilder from '@axe-core/playwright';
import { findings } from './accessibility.mjs';

test.use({ deviceScaleFactor: 1, reducedMotion: 'reduce', locale: 'de-DE', timezoneId: 'Europe/Berlin' });
test.describe.configure({ timeout: 45000 });

async function capture(page, info, name) {
  const path = info.outputPath(name + '.png');
  await page.screenshot({ path });
  return path;
}

async function openOffline(page) {
  let calls = 0;
  await page.clock.setFixedTime(new Date('2026-12-27T12:00:00Z'));
  await page.route('**/api/health', route => ++calls === 1
    ? route.fulfill({ status: 503, json: { status: 'DOWN' } })
    : route.fulfill({ json: { status: 'UP' } }));
  await page.goto('/diagnose');
  await expect(page.getByRole('status')).toHaveText('Server nicht verfügbar');
  await page.evaluate(() => document.fonts.ready);
  return () => calls;
}

for (const theme of ['light', 'dark']) {
  test.describe(theme, () => {
    test.use({ colorScheme: theme });
    for (const width of [1024, 1440]) {
      test(`QA-32 · ${width} × 900`, async ({ page }) => {
        await page.setViewportSize({ width, height: 900 });
        await openOffline(page);
        const snapshot = state => expect(page).toHaveScreenshot(`${theme}-${width}-${state}.png`,
          { animations: 'disabled', maxDiffPixels: 0 });
        await snapshot('error');
        await page.getByRole('button').click();
        await expect(page.getByRole('status')).toHaveText('Server bereit');
        await snapshot('success');
      });
    }

    test('QA-33 · axe', async ({ page }, info) => {
      await openOffline(page);
      for (const state of ['error', 'success']) {
        const { violations } = await new AxeBuilder({ page }).analyze();
        const report = findings(theme, state, violations);
        const name = `axe-${theme}-${state}.json`;
        const path = info.outputPath(name);
        await writeFile(path, JSON.stringify(report, null, 2));
        await info.attach(name, { path, contentType: 'application/json' });
        expect.soft(report.filter(item => item.blocks)).toEqual([]);
        if (state === 'error') {
          await page.getByRole('button').click();
          await expect(page.getByRole('status')).toHaveText('Server bereit');
        }
      }
    });

    for (const key of ['Enter', 'Space']) {
      test(`QA-34 · ${key}`, async ({ page }, info) => {
        const calls = await openOffline(page);
        const retry = page.getByRole('button', { name: 'Erneut prüfen' });
        async function focusEvidence(name) {
          await expect(retry).toBeFocused();
          await expect(retry).toBeVisible();
          await expect(retry).toHaveCSS('outline-style', 'solid');
          await info.attach(name, { path: await capture(page, info, name), contentType: 'image/png' });
        }
        await page.keyboard.press('Tab');
        await focusEvidence('vorher');
        expect(calls()).toBe(1);
        await page.keyboard.press(key);
        await expect(page.getByRole('status')).toHaveText('Server bereit');
        await focusEvidence('nachher');
        expect(calls()).toBe(2);
      });
    }
  });
}
