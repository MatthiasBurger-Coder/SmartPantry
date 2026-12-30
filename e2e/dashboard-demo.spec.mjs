import { expect, test } from '@playwright/test';
import { emptyOverview } from '../apps/admin/src/overviewFixture.js';
import AxeBuilder from '@axe-core/playwright';

test.beforeEach(async ({ page }) => {
  await page.route('**/api/v1/me/overview', route => route.fulfill({ json: emptyOverview }));
});

test.use({ viewport: { width: 1347, height: 756 }, deviceScaleFactor: 1, colorScheme: 'light' });
test.describe.configure({ timeout: 30000 });

test.beforeEach(async ({ page }) => {
  await page.route('**/api/v1/session', route => route.fulfill({ json: {
    id: '550e8400-e29b-41d4-a716-446655440000', displayName: 'Alex'
  } }));
  await page.goto('/');
  await expect(page.getByText('0 Produkte')).toBeVisible();
  await page.evaluate(() => document.fonts.ready);
});

test('HOME-02 · eine Einkaufskachel mit Listenzuordnung je Eintrag', async ({ page }, testInfo) => {
  await page.route('**/api/v1/me/overview', route => route.fulfill({ json: {
    ...emptyOverview,
    household: {name: 'Zuhause', members: 2, role: 'ADMIN'},
    shopping: {total: 2, shared: 1, today: 2, preview: [
      {id: 'p', name: 'Kaffee', quantity: 0.5, unit: 'kg', shared: false},
      {id: 's', name: 'Brot', quantity: 1, unit: 'Stück', shared: true}
    ]}
  }}));
  await page.reload();
  const list = page.getByRole('region', {name: 'Einkaufsliste'});
  await expect(list.getByText('2 Produkte')).toBeVisible();
  await expect(list.locator('.overview-item').filter({hasText: 'Kaffee'})).toContainText('Private Liste');
  await expect(list.locator('.overview-item').filter({hasText: 'Brot'})).toContainText('Gemeinschaftsliste');
  await expect(page.getByText('Einkaufsliste (Vorschau)')).toHaveCount(0);
  await expect(page.locator('.demo-cards strong')).toHaveText(['Zuhause', 'Helles Design', 'Noch nicht verfügbar']);
  for (const name of ['Mein Profil', 'Einstellungen', 'Abmelden']) {
    const control = page.getByRole('button', { name, exact: true });
    await expect(control).toBeInViewport({ ratio: 1 });
    await control.click({ trial: true });
  }
  for (const link of await page.locator('.demo-link').all()) await expect(link).toBeInViewport({ ratio: 1 });
  expect(await page.evaluate(() => [document.documentElement.scrollWidth, document.documentElement.scrollHeight]))
    .toEqual([1347, 756]);
  const path = testInfo.outputPath('dashboard.png');
  await page.screenshot({ path });
  await testInfo.attach('Übersicht mit synthetischer Sitzung', { path, contentType: 'image/png' });
  expect((await new AxeBuilder({ page }).analyze()).violations.map(item => item.id)).toEqual([]);
});

test('HOME-03/04 · Hinweise verändern die leere Liste nicht', async ({ page }) => {
  const effects = [];
  page.on('request', request => effects.push(request.resourceType()));
  page.on('filechooser', () => effects.push('Dateiauswahl'));
  await page.evaluate(() => {
    window.demoEffects = [];
    document.addEventListener('submit', event => {
      event.preventDefault();
      window.demoEffects.push('Formular');
    });
    for (const method of ['setItem', 'removeItem', 'clear']) {
      Storage.prototype[method] = () => window.demoEffects.push(method);
    }
  });
  const button = name => page.getByRole('button', { name, exact: true });
  const dialog = page.getByRole('dialog');
  async function check(trigger, title) {
    await trigger.click();
    await expect(dialog).toHaveAccessibleName(title);
    await expect(button('Schließen')).toBeFocused();
    await page.keyboard.press('Escape');
    await expect(dialog).toHaveCount(0);
    await expect(trigger).toBeFocused();
  }
  for (const title of ['Kassenbons', 'Einstellungen']) {
    await check(button(title), title);
    await check(page.locator('.demo-cards button').filter({ hasText: title }), title);
  }
  await button('Kassenbons').click();
  await button('Übersicht').click();
  await expect(dialog).toHaveCount(0);

  await expect(page.getByRole('checkbox')).toHaveCount(0);
  await expect(page.getByText('Deine private Liste ist leer.')).toBeVisible();
  expect(await page.evaluate(() => window.demoEffects)).toEqual([]);
  expect(effects).toEqual([]);
  await page.reload();
  await expect(page.getByText('0 Produkte')).toBeVisible();
});

test('HH-01/04 · die Übersicht öffnet die Haushalts- und Privatlistenwege per Tastatur', async ({ page }) => {
  await page.route('**/api/v1/me/household', route => route.fulfill({ status: 204 }));
  await page.route('**/api/v1/me/notifications', route => route.fulfill({ json: [] }));
  await page.route('**/api/v1/me/shopping-list/items', route => route.fulfill({ json: [] }));
  const button = name => page.getByRole('button', { name, exact: true });
  const card = name => page.locator('.demo-cards button').filter({ hasText: name });
  await button('Benachrichtigungen').focus();
  await page.keyboard.press('Enter');
  await expect(page.getByRole('heading', { name: 'Benachrichtigungen' })).toBeFocused();
  await expect(page.getByText('Du hast keine Hinweise.')).toBeVisible();
  await button('Übersicht').click();
  for (const trigger of [button('Gemeinschaften'), card('Gemeinschaften')]) {
    await trigger.focus();
    await page.keyboard.press('Enter');
    await expect(page.getByRole('heading', { name: 'Haushalt', exact: true })).toBeFocused();
    await button('Haushalt gründen').click();
    await expect(page.getByLabel('Haushaltsname')).toBeFocused();
    expect((await new AxeBuilder({ page }).analyze()).violations.map(item => item.id)).toEqual([]);
    await button('Abbrechen').click();
    await button('Übersicht').click();
  }
  for (const trigger of [button('Einkaufsliste'), button('Zur Einkaufsliste')]) {
    await trigger.focus();
    await page.keyboard.press('Enter');
    await expect(page.getByRole('heading', { name: 'Meine Einkaufsliste' })).toBeFocused();
    await expect(page.getByText('Deine persönliche Einkaufsliste ist leer.')).toBeVisible();
    await button('Übersicht').click();
  }
  await button('Artikel hinzufügen').click();
  await expect(page.getByLabel('Artikelname')).toBeFocused();
  expect((await new AxeBuilder({ page }).analyze()).violations.map(item => item.id)).toEqual([]);
});
