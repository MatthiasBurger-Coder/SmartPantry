import { expect, test } from '@playwright/test';
import { emptyOverview } from '../apps/admin/src/overviewFixture.js';
import AxeBuilder from '@axe-core/playwright';
import { findings } from './accessibility.mjs';

test.beforeEach(async ({ page }) => {
  await page.route('**/api/v1/me/overview', route => route.fulfill({ json: emptyOverview }));
});

test.describe.configure({ timeout: 45000 });

test('HOME-06 · nach Abmeldung bleibt ein verspätetes Profil auch über Zurück gesperrt', async ({ page }) => {
  let signedIn = true;
  await page.route('**/api/v1/session', route => {
    if (route.request().method() === 'DELETE') {
      signedIn = false;
      return route.fulfill({ status: 204 });
    }
    return signedIn ? route.fulfill({ json: {
      id: '550e8400-e29b-41d4-a716-446655440000', displayName: 'Alex'
    } }) : route.fulfill({ status: 401 });
  });
  const pending = Promise.withResolvers();
  await page.route('**/api/v1/me/profile', route => pending.resolve(route));
  await page.goto('/');
  await page.getByRole('button', { name: 'Mein Profil', exact: true }).click();
  const profile = await pending.promise;
  await page.getByRole('button', { name: 'Abmelden' }).click();
  const login = page.getByRole('heading', { name: 'Anmelden' });
  await expect(login).toBeVisible();
  await profile.fulfill({ json: { displayName: 'Alex', email: 'alex@example.invalid' } });
  await expect(login).toBeVisible();
  await page.getByRole('link', { name: 'Verbindung prüfen' }).click();
  await expect(page).toHaveURL(/\/diagnose$/);
  await page.goBack();
  await expect(login).toBeVisible();
  await expect(page.getByRole('navigation')).toHaveCount(0);
  await expect(page.getByLabel('Anzeigename')).toHaveCount(0);
});

test('HOME-06 · der Sitzungsablauf entfernt auch einen offenen Hinweis', async ({ page }) => {
  await page.clock.install();
  await page.route('**/api/v1/session', route => route.fulfill({
    headers: { 'X-Session-Remaining-Ms': '60000' },
    json: { id: '550e8400-e29b-41d4-a716-446655440000', displayName: 'Alex' }
  }));
  await page.goto('/');
  await page.getByRole('button', { name: 'Kassenbons', exact: true }).click();
  await expect(page.getByRole('dialog')).toBeVisible();
  await page.clock.fastForward(60000);
  await expect(page.getByRole('heading', { name: 'Anmelden' })).toBeFocused();
  await expect(page.getByRole('dialog')).toHaveCount(0);
  await expect(page.getByRole('navigation')).toHaveCount(0);
});

test('AUTHUI-3 · die letzte Sitzungsminute endet auch ohne weitere Eingabe', async ({ page }) => {
  await page.clock.install();
  const headers = { 'X-Session-Remaining-Ms': '60000' };
  await page.route('**/api/v1/session', route => route.fulfill({ headers, json: {
    id: '550e8400-e29b-41d4-a716-446655440000', displayName: 'Alex'
  } }));
  await page.route('**/api/v1/me/profile', route => route.fulfill({ headers, json: {
    displayName: 'Alex', email: 'alex@example.invalid', firstName: null,
    lastName: null, phoneNumber: null, address: null
  } }));
  await page.goto('/');
  await page.getByRole('button', { name: 'Mein Profil', exact: true }).click();
  await page.getByLabel('Vorname').fill('Entwurf');
  await page.clock.fastForward(60000);
  await expect(page.getByRole('heading', { name: 'Anmelden' })).toBeVisible();
  await expect(page.getByLabel('Vorname')).toHaveCount(0);
  await expect(page.getByLabel('E-Mail-Adresse')).toHaveValue('');
});

for (const theme of ['light', 'dark']) {
  test(`P54 · Profil mit Tastatur und axe · ${theme}`, async ({ page }) => {
    await page.emulateMedia({ colorScheme: theme });
    await page.route('**/api/v1/session', route => route.fulfill({ json: {
      id: '550e8400-e29b-41d4-a716-446655440000', displayName: 'Alex'
    } }));
    const data = { email: 'alex@example.invalid', displayName: 'Alex', firstName: null,
      lastName: null, phoneNumber: null, address: null };
    const patches = [];
    await page.route('**/api/v1/me/profile', route => {
      if (route.request().method() === 'PATCH') {
        const patch = route.request().postDataJSON();
        patches.push(patch);
        Object.assign(data, patch);
      }
      return route.fulfill({ json: data });
    });

    async function focused(element) {
      await expect(element).toBeFocused();
      await expect(element).toHaveCSS('outline-style', 'solid');
      await expect(element).toBeInViewport();
    }
    async function scan(state) {
      const { violations } = await new AxeBuilder({ page }).analyze();
      expect(findings(theme, state, violations).filter(item => item.blocks)).toEqual([]);
    }

    await page.goto('/');
    await expect(page.getByRole('heading', { name: 'Guten Morgen, Alex!' })).toBeFocused();
    await scan('dashboard');
    for (const name of ['Übersicht', 'Einkaufsliste', 'Kassenbons', 'Gemeinschaften', 'Mein Profil']) {
      await page.keyboard.press('Tab');
      await focused(page.getByRole('button', { name, exact: true }));
    }
    await page.keyboard.press('Enter');
    await expect(page.getByLabel('Anzeigename')).toHaveValue('Alex');
    await page.keyboard.press('Tab');
    await focused(page.getByLabel('Anzeigename'));
    await scan('profile');
    await page.keyboard.press('End');
    await page.keyboard.type(' Test');
    for (const label of [/E-Mail-Adresse/, 'Vorname', 'Nachname', 'Telefonnummer', 'Straße']) {
      await page.keyboard.press('Tab');
      await focused(page.getByLabel(label));
    }
    await page.keyboard.type('Testweg');
    await page.keyboard.press('Enter');
    await expect(page.getByRole('alert')).toContainText('Hausnummer');
    await focused(page.getByLabel('Hausnummer'));
    await scan('profile-error');
    expect(patches).toEqual([]);
    for (const value of ['12a', '01067', 'Dresden', 'DE', 'Hof']) {
      await page.keyboard.type(value);
      await page.keyboard.press('Tab');
    }
    await focused(page.getByRole('button', { name: 'Anschrift entfernen' }));
    await page.keyboard.press('Tab');
    await focused(page.getByRole('button', { name: 'Speichern' }));
    await page.keyboard.press('Space');
    await expect(page.getByText('Alex Test', { exact: true })).toBeVisible();
    await expect(page.getByRole('heading', { name: 'Guten Morgen, Alex Test!' })).toBeFocused();
    await expect(page.getByRole('alert')).toHaveText('Profil gespeichert.');
    expect(patches).toEqual([{ displayName: 'Alex Test', address: {
      street: 'Testweg', houseNumber: '12a', postalCode: '01067', city: 'Dresden',
      countryCode: 'DE', addressAddition: 'Hof'
    } }]);
  });
}
