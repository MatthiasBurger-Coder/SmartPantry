import { expect, test } from '@playwright/test';
import AxeBuilder from '@axe-core/playwright';
import { findings } from './accessibility.mjs';

test.describe.configure({ timeout: 45000 });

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
    await expect(page.getByRole('heading', { name: 'Mein Konto' })).toBeVisible();
    await page.keyboard.press('Tab');
    await focused(page.getByRole('button', { name: 'Mein Profil' }));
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
    expect(patches).toEqual([{ displayName: 'Alex Test', address: {
      street: 'Testweg', houseNumber: '12a', postalCode: '01067', city: 'Dresden',
      countryCode: 'DE', addressAddition: 'Hof'
    } }]);
  });
}
