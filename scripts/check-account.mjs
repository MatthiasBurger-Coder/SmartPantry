import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';
import { chromium, expect } from '@playwright/test';
import AxeBuilder from '@axe-core/playwright';

const url = 'http://127.0.0.1:25173';
const mail = 'http://127.0.0.1:28025/api/v1/';
const email = randomUUID() + '@example.invalid';
const password = randomUUID();
const browser = await chromium.launch();
const context = await browser.newContext();
const page = await context.newPage();
const button = name => page.getByRole('button', { name, exact: true }).click({ timeout: 5000 });
const field = (name, value) => page.getByLabel(name, { exact: true }).fill(value, { timeout: 5000 });
const title = name => expect(page.getByRole('heading', { name, exact: true })).toBeVisible();
async function mailCode() {
  for (let attempt = 0; attempt < 30; attempt++) {
    const { messages } = await (await fetch(mail + 'messages')).json();
    const item = messages.find(m => m.To.some(r => r.Address === email));
    if (item) {
      const message = await (await fetch(mail + 'message/' + item.ID)).json();
      return message.Text.match(/\b\d{8}\b/)[0];
    }
    await page.waitForTimeout(500);
  }
  throw Error('Bestätigungsmail fehlt');
}
async function scan() {
  for (const colorScheme of ['light', 'dark']) {
    await page.emulateMedia({ colorScheme });
    const { violations } = await new AxeBuilder({ page }).analyze();
    assert.deepEqual(violations.filter(v => ['serious', 'critical'].includes(v.impact)).map(v => v.id), []);
  }
}

try {
  await page.goto(url);
  await title('Anmelden');
  await scan();
  await button('Konto erstellen');
  await field('Anzeigename', 'Testperson');
  await field('E-Mail-Adresse', email);
  await field('Passwort', password);
  await button('Konto erstellen');
  await expect(page.getByRole('alert')).toContainText('stimme den Bedingungen zu');
  await page.getByRole('checkbox').check();
  await scan();
  let original;
  await page.route('**/api/v1/users', async route => {
    const key = route.request().headers()['idempotency-key'];
    if (!original) {
      original = key;
      assert.equal((await route.fetch()).status(), 201);
      return route.abort();
    }
    assert.ok(original === key);
    return route.continue();
  });
  await button('Konto erstellen');
  await expect(page.getByRole('alert')).toContainText('Antwort');
  await button('Konto erstellen');
  await title('E-Mail bestätigen');
  await scan();
  const code = await mailCode();
  await button('Zur Anmeldung');
  await field('Passwort', password);
  await button('Anmelden');
  await expect(page.getByRole('alert')).toContainText('fehlgeschlagen');
  await page.reload();
  await button('E-Mail bestätigen');
  await field('E-Mail-Adresse', email);
  await field('Bestätigungscode', code);
  await button('E-Mail bestätigen');
  await title('Anmelden');
  await field('Passwort', password);
  await button('Anmelden');
  await title('Mein Konto');
  await scan();
  const cookie = (await context.cookies(url + '/api/v1/session')).find(c => c.name === 'sp_session');
  assert.ok(cookie?.httpOnly && cookie.sameSite === 'Strict');
  await page.reload();
  await title('Mein Konto');
  await page.route('**/api/v1/session', route => route.abort());
  await button('Abmelden');
  await title('Abmeldung ausstehend');
  await page.reload();
  await title('Abmeldung ausstehend');
  await expect(page.getByText('Testperson')).toHaveCount(0);
  await page.unroute('**/api/v1/session');
  await page.evaluate(() => window.dispatchEvent(new Event('online')));
  await title('Anmelden');
  const old = await fetch(url + '/api/v1/session', { headers: { Cookie: cookie.name + '=' + cookie.value } });
  assert.equal(old.status, 401);
  console.log('Chromium: Registrierung, Wiederholung, Mailpit, Bestätigung, Sitzung, Offline-Abmeldung, axe OK');
} finally { await browser.close(); }
