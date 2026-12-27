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
  const account = () => expect(page.getByRole('heading', { name: 'Mein Konto' })).toBeVisible();
  await page.goto(admin);
  await button('Konto erstellen');
  await input('displayName').fill('Testperson');
  await page.getByLabel('E-Mail-Adresse').fill(email);
  await page.getByLabel('Passwort').fill(password);
  await page.getByRole('checkbox').check();
  await button('Konto erstellen');
  await page.getByLabel('Bestätigungscode').fill(await code());
  await button('E-Mail bestätigen');
  await page.getByLabel('Passwort').fill(password);
  await button('Anmelden');
  await account();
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
        await account();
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
  await second.getByRole('button', { name: 'Abmelden' }).click();
  await expect(second.getByRole('heading', { name: 'Anmelden' })).toBeVisible();
  await page.goBack();
  await expect(page.getByRole('heading', { name: 'Anmelden' })).toBeVisible();
  await expect(input('firstName')).toHaveCount(0);
  console.log('Chromium und Android-Sitzungsadapter – Anschrift und Telefon in beiden Richtungen geprüft.');
} finally {
  await browser.close();
}
