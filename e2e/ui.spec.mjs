import { writeFile } from 'node:fs/promises';
import { test, expect } from '@playwright/test';
import { emptyOverview } from '../apps/admin/src/overviewFixture.js';
import AxeBuilder from '@axe-core/playwright';
import { findings } from './accessibility.mjs';

test.beforeEach(async ({ page }) => {
  await page.route('**/api/v1/me/overview', route => route.fulfill({ json: emptyOverview }));
});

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
        await page.getByRole('button', { name: 'Erneut prüfen' }).click();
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
          await page.getByRole('button', { name: 'Erneut prüfen' }).click();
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

for (const input of ['Enter', 'Space', 'click', 'Sitzung']) {
  test('#94 · Rückkehr ' + input, async ({ page }) => {
    await page.setViewportSize({ width: 320, height: 700 });
    const calls = [];
    await page.route('**/api/v1/session', route => {
      calls.push(route.request().method());
      return input === 'Sitzung' ? route.fulfill({ json: {
        id: '550e8400-e29b-41d4-a716-446655440000', displayName: 'Alex'
      } }) : route.fulfill({ status: 401 });
    });
    let checks = 0;
    await page.route('**/api/health', route => {
      checks++;
      return route.fulfill({ json: { status: 'UP' } });
    });
    if (input === 'click') {
      await page.goto('/');
      await page.getByRole('link', { name: 'Verbindung prüfen' }).click();
      calls.length = 0;
    } else await page.goto(input === 'Space' ? '/diagnose?ziel=x#status' : '/diagnose');
    await expect(page.getByRole('status')).toHaveText('Server bereit');
    const back = page.getByRole('button', { name: 'Zurück zur Anmeldung' });
    await page.keyboard.press('Tab');
    await page.keyboard.press('Tab');
    await expect(back).toBeFocused();
    await expect(back).toBeInViewport({ ratio: 1 });
    if (input === 'Enter' || input === 'Space') await page.keyboard.press(input);
    else await back.click();
    await expect(page).toHaveURL('/');
    if (input === 'Sitzung') await expect(page.getByRole('button', { name: 'Abmelden' })).toBeVisible();
    else {
      await expect(page.getByLabel('E-Mail-Adresse')).toBeVisible();
      await expect(page.getByLabel('Passwort')).toBeVisible();
      await expect(page.getByRole('button', { name: 'Anmelden', exact: true })).toBeVisible();
    }
    expect(calls).toEqual(['GET']);
    expect(checks).toBe(1);
  });
}
