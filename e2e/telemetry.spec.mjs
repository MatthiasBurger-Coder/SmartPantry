import { test, expect } from '@playwright/test';

test('LOG-11 · Chrome überträgt beide globalen Fehler genau einmal ohne Rohdaten', async ({page}) => {
  const events = [];
  await page.route('**/api/health', route => route.fulfill({ json: {status:'UP'} }));
  await page.route('**/api/telemetry/logs', route => {
    events.push(...route.request().postDataJSON().events);
    return route.fulfill({status:204});
  });
  await page.goto('/diagnose');
  await expect(page.getByText('Server bereit')).toBeVisible();
  await page.evaluate(() => {
    setTimeout(() => { throw Error('synthetic-only'); }, 0);
    setTimeout(() => { Promise.reject(Error('synthetic-only')); }, 10);
  });
  await expect.poll(() => events.length, {timeout: 10000}).toBe(2);
  expect(events.map(e => e.eventCode).sort()).toEqual(['UI_ERROR','UNHANDLED_REJECTION']);
  expect(JSON.stringify(events)).not.toContain('synthetic-only');
});
