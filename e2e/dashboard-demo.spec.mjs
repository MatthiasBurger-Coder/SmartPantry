import { expect, test } from '@playwright/test';
import AxeBuilder from '@axe-core/playwright';

test.use({ viewport: { width: 1347, height: 756 }, deviceScaleFactor: 1, colorScheme: 'light' });
test.describe.configure({ timeout: 30000 });

test.beforeEach(async ({ page }) => {
  await page.route('**/api/v1/session', route => route.fulfill({ json: {
    id: '550e8400-e29b-41d4-a716-446655440000', displayName: 'Alex'
  } }));
  await page.goto('/');
  await expect(page.getByText('14 Produkte')).toBeVisible();
  await page.evaluate(() => document.fonts.ready);
});

test('HOME-02 · vier Kacheln über zwei gleich breiten Vorschauen', async ({ page }, testInfo) => {
  const bounds = selector => page.locator(selector).evaluateAll(nodes =>
    nodes.map(node => node.getBoundingClientRect().toJSON()));
  const cards = await bounds('.demo-cards button');
  const previews = await bounds('.demo-previews section');
  const tools = await bounds('.demo-tools > *');
  const centers = tools.map(tool => tool.top + tool.height / 2);
  expect(Math.max(...centers) - Math.min(...centers)).toBeLessThan(1);
  expect(cards).toHaveLength(4);
  expect(previews).toHaveLength(2);
  expect(cards.every(card => card.top === cards[0].top && card.bottom < previews[0].top)).toBe(true);
  expect(previews[0].top).toBe(previews[1].top);
  expect(previews[0].width).toBeCloseTo(previews[1].width, 1);
  await expect(page.locator('.demo-cards strong')).toHaveText(['14 Produkte', '12 Belege', '1 Aktiv', 'System bereit']);
  await expect(page.locator('.demo-previews h2')).toHaveText(['Einkaufsliste (Vorschau)', 'Kassenbons (Letzte Belege)']);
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

test('HOME-03/04 · Demoeinstiege zeigen Hinweise und die vier Auswahlen bleiben lokal', async ({ page }) => {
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
  await check(button('Alle Kassenbons'), 'Kassenbons');
  await button('Kassenbons').click();
  await button('Übersicht').click();
  await expect(dialog).toHaveCount(0);

  const boxes = page.getByRole('checkbox');
  await expect(boxes).toHaveCount(4);
  const cards = page.locator('.demo-cards');
  const totals = await cards.innerText();
  for (const box of await boxes.all()) {
    await box.check();
    await expect(page.locator(':checked')).toHaveCount(1);
    expect(await cards.innerText()).toBe(totals);
    await box.uncheck();
  }
  await boxes.first().check();
  await check(button('Bon hochladen'), 'Bon hochladen');
  for (const store of ['REWE', 'ALDI Süd', 'EDEKA', 'Lidl']) {
    await check(page.locator('.demo-receipt').filter({ hasText: store }), store);
  }
  const search = page.getByRole('searchbox');
  await search.fill('Milch');
  await search.press('Enter');
  await expect(dialog).toHaveAccessibleName('Suche');
  await button('Schließen').click();
  await expect(search).toBeFocused();
  await page.getByText('Premium').click();
  await expect(dialog).toHaveCount(0);
  await expect(boxes.first()).toBeChecked();
  expect(await page.evaluate(() => window.demoEffects)).toEqual([]);
  expect(effects).toEqual([]);
  await page.reload();
  await expect(boxes).toHaveCount(4);
  await expect(page.locator(':checked')).toHaveCount(0);
  expect(await cards.innerText()).toBe(totals);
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
  for (const trigger of [button('Einkaufsliste'), card('Einkaufsliste'), button('Zur Einkaufsliste'),
    button('10 weitere Artikel auf der Liste')]) {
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
