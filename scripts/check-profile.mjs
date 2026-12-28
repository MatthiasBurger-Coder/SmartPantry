// Isolierter Kontotest mit lokalem Vite-Proxy und Mailpit. Der zweite Client
// nutzt den Android-Sitzungsadapter in Node, ohne Emulator und ohne Persistenz.
import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';
import { setTimeout as pause } from 'node:timers/promises';
import { chromium, expect } from '@playwright/test';
import { createAccount, profileLabels } from '../packages/api/index.js';

const admin = 'http://127.0.0.1:' + Number(process.argv[2] ?? 25173);
const mail = 'http://127.0.0.1:' + Number(process.argv[3] ?? 28025) + '/api/v1/';
const email = randomUUID() + '@example.invalid';
const password = randomUUID();
const storage = new Map();
const mobile = createAccount({ android: true, uuid: randomUUID,
  request: (path, init) => fetch(admin + path, init),
  storage: {
    get: async key => storage.get(key),
    set: async (key, value) => storage.set(key, value),
    remove: async key => storage.delete(key)
  }
});
const address = { street: 'Testweg', houseNumber: '12a', postalCode: '01067', city: 'Dresden',
  countryCode: 'DE', addressAddition: 'Hof' };
const contact = { ...address, phoneNumber: '+4915123456789' };
const empty = Object.fromEntries(Object.keys(contact).map(key => [key, '']));

async function code() {
  for (let attempt = 0; attempt < 30; attempt++) {
    const { messages } = await (await fetch(mail + 'messages')).json();
    const message = messages.find(item => item.To.some(to => to.Address === email));
    if (message) {
      const { Text } = await (await fetch(mail + 'message/' + message.ID)).json();
      return Text.match(/\b\d{8}\b/)[0];
    }
    await pause(500);
  }
  throw Error('Bestätigungsmail fehlt');
}

const browser = await chromium.launch();
try {
  const context = await browser.newContext();
  const page = await context.newPage();
  page.setDefaultTimeout(10000);
  const button = name => page.getByRole('button', { name, exact: true }).click();
  const input = key => page.getByLabel(profileLabels[key], { exact: true });
  async function account(name) {
    await expect(page.getByRole('heading', { name: `Guten Morgen, ${name}!` })).toBeVisible();
    await expect(page.getByRole('region', { name: 'Benutzerkonto' }).getByText(name, { exact: true })).toBeVisible();
  }
  await page.goto(admin);
  await button('Konto erstellen');
  await input('displayName').fill('Alex');
  await page.getByLabel('E-Mail-Adresse').fill(email);
  await page.getByLabel('Passwort').fill(password);
  await page.getByRole('checkbox').check();
  await button('Konto erstellen');
  await page.getByLabel('Bestätigungscode').fill(await code());
  await button('E-Mail bestätigen');
  await page.getByLabel('Passwort').fill(password);
  await button('Anmelden');
  await account('Alex');
  const milk = page.getByRole('checkbox', { name: /Milch/ });
  await milk.check();
  const responseFor = (client, method, path) => client.waitForResponse(response =>
    response.request().method() === method && response.url() === admin + '/api/v1/' + path);
  let patches = 0;
  page.on('request', request => {
    if (request.method() === 'PATCH') patches++;
  });
  await button('Mein Profil');
  await input('displayName').fill('Sam');
  const saved = responseFor(page, 'PATCH', 'me/profile');
  await button('Speichern');
  assert.equal((await saved).status(), 200);
  await account('Sam');
  await page.reload();
  await account('Sam');
  await expect(milk).not.toBeChecked();
  await expect(page.getByText('14 Produkte')).toBeVisible();
  const fresh = responseFor(page, 'GET', 'me/profile');
  await button('Mein Profil');
  const profile = await fresh;
  assert.equal(profile.status(), 200);
  assert.equal((await profile.json()).displayName, 'Sam');
  await expect(input('displayName')).toHaveValue('Sam');
  await input('displayName').fill('Pat');
  await button('Abbrechen');
  await account('Sam');
  await page.reload();
  await account('Sam');
  assert.equal(patches, 1);

  // ZZ passiert die Formatprüfung, ist aber kein gültiges ISO-Länderkürzel.
  await button('Mein Profil');
  await input('displayName').fill('Pat');
  for (const [key, value] of Object.entries({ ...address, countryCode: 'ZZ' })) await input(key).fill(value);
  const rejected = page.waitForResponse(response => response.request().method() === 'PATCH');
  await button('Speichern');
  assert.equal((await rejected).status(), 400);
  await expect(input('countryCode')).toBeFocused();
  await expect(page.getByRole('alert')).toContainText('Ländercode');
  await button('Abbrechen');
  await account('Sam');

  // Erst nach dem echten Commit die Antwort zum Browser unterbrechen.
  await button('Mein Profil');
  await expect(input('displayName')).toHaveValue('Sam');
  await input('displayName').fill('Kim');
  await page.route('**/api/v1/me/profile', async route => {
    assert.equal(route.request().method(), 'PATCH');
    assert.equal((await route.fetch()).status(), 200);
    await route.abort();
  }, { times: 1 });
  await button('Speichern');
  await expect(page.getByRole('button', { name: 'Speichern' })).toHaveCount(0);
  await button('Profil neu laden');
  await expect(input('displayName')).toHaveValue('Kim');
  await button('Abbrechen');
  await account('Kim');
  assert.equal(patches, 3);
  await mobile.act('start');
  mobile.edit('email', email);
  mobile.edit('password', password);
  await mobile.act('submit');
  assert.equal(mobile.snapshot().screen, 'account');

  for (const pcWrites of [true, false]) {
    for (const [changes, expected] of [[contact, contact], [{ phoneNumber: '' }, { ...address, phoneNumber: '' }],
      [null, empty]]) {
      if (pcWrites) {
        await button('Mein Profil');
        if (changes) {
          for (const [key, value] of Object.entries(changes)) await input(key).fill(value);
        } else await button('Anschrift entfernen');
        await button('Speichern');
        await account('Kim');
        await mobile.act('profile');
        for (const [key, value] of Object.entries(expected)) assert.equal(mobile.snapshot().profile?.[key], value);
        await mobile.act('cancelProfile');
      } else {
        await mobile.act('profile');
        if (changes) {
          for (const [key, value] of Object.entries(changes)) mobile.editProfile(key, value);
        } else await mobile.act('removeAddress');
        await mobile.act('saveProfile');
        assert.equal(mobile.snapshot().screen, 'account');
        await page.reload();
        await button('Mein Profil');
        for (const [key, value] of Object.entries(expected)) await expect(input(key)).toHaveValue(value);
        await button('Abbrechen');
      }
    }
  }
  await mobile.act('logout');
  await button('Mein Profil');
  await input('firstName').fill('Entwurf');
  await page.goto(admin + '/diagnose');
  const second = await context.newPage();
  await second.goto(admin);
  const deleted = responseFor(second, 'DELETE', 'session');
  await second.getByRole('button', { name: 'Abmelden' }).click();
  assert.equal((await deleted).status(), 204);
  await expect(second.getByRole('heading', { name: 'Anmelden' })).toBeVisible();
  await page.goBack();
  await expect(page.getByRole('heading', { name: 'Anmelden' })).toBeVisible();
  await expect(input('firstName')).toHaveCount(0);
  await expect(page.getByRole('navigation')).toHaveCount(0);
  await page.goto(admin);
  await expect(page.getByRole('heading', { name: 'Anmelden' })).toBeVisible();
  await expect(input('firstName')).toHaveCount(0);
  await expect(page.getByRole('navigation')).toHaveCount(0);
  console.log('Übersicht, Profil, Abbruch, HTTP 400, Antwortverlust, Kontoschutz und Austausch mit Android-Sitzungsadapter geprüft.');
} finally {
  await browser.close();
}
