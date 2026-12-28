// Chromium mit isoliertem Vite-Proxy, PostgreSQL-Backend und Mailpit.
import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';
import { setTimeout as pause } from 'node:timers/promises';
import { chromium, expect } from '@playwright/test';

const [webPort, mailPort] = process.argv.slice(2).map(Number);
assert.ok([webPort, mailPort].every(port => Number.isInteger(port) && port > 0 && port <= 65535),
  'Aufruf: node scripts/check-community.mjs <Vite-Port> <Mailpit-Port>');
const web = 'http://127.0.0.1:' + webPort;
const mail = 'http://127.0.0.1:' + mailPort + '/api/v1/';

async function confirmationCode(email) {
  for (let attempt = 0; attempt < 30; attempt++) {
    const inbox = await (await fetch(mail + 'messages')).json();
    const entry = inbox.messages.find(message => message.To.some(person => person.Address === email));
    if (entry) {
      const message = await (await fetch(mail + 'message/' + entry.ID)).json();
      return message.Text.match(/\b\d{8}\b/)[0];
    }
    await pause(500);
  }
  throw Error('Bestätigungsmail fehlt');
}

const browser = await chromium.launch();
try {
  const page = await browser.newPage();
  page.setDefaultTimeout(10000);
  const button = name => page.getByRole('button', { name, exact: true }).click();
  const field = (name, value) => page.getByLabel(name, { exact: true }).fill(value);

  async function registerAndSignIn(name) {
    const email = randomUUID() + '@example.invalid';
    const password = randomUUID();
    await button('Konto erstellen');
    await field('Anzeigename', name);
    await field('E-Mail-Adresse', email);
    await field('Passwort', password);
    await page.getByRole('checkbox').check();
    await button('Konto erstellen');
    await field('Bestätigungscode', await confirmationCode(email));
    await button('E-Mail bestätigen');
    await field('Passwort', password);
    await button('Anmelden');
    await expect(page.getByRole('heading', { name: 'Guten Morgen, ' + name + '!' })).toBeVisible();
  }

  // Das Backend bestätigt den ersten Commit. Nur seine Antwort zum Browser geht verloren.
  async function retryAfterCommit(path, submit) {
    let first;
    await page.route(web + path, async route => {
      const response = await route.fetch();
      first = { status: response.status(), data: await response.json() };
      await route.abort();
    }, { times: 1 });
    await button(submit);
    await expect(page.getByRole('alert')).toBeVisible();
    assert.equal(first.status, 201);
    const replay = page.waitForResponse(response => response.url() === web + path &&
      response.request().method() === 'POST');
    await button(submit);
    const saved = await replay;
    assert.equal(saved.status(), 200);
    assert.equal((await saved.json()).id, first.data.id);
  }

  await page.goto(web);
  await registerAndSignIn('Alex');
  await button('Artikel hinzufügen');
  await field('Artikelname', 'Kaffee');
  await field('Menge', '0.5');
  await field('Einheit', 'kg');
  await field('Private Notiz (optional)', 'Mahlgrad prüfen');
  await retryAfterCommit('/api/v1/me/shopping-list/items', 'Hinzufügen');
  await expect(page.getByRole('listitem')).toHaveCount(1);
  await button('Gemeinschaften');
  await expect(page.getByText('Du gehörst noch keinem Haushalt an.')).toBeVisible();
  await button('Haushalt gründen');
  await field('Haushaltsname', 'Zuhause');
  await retryAfterCommit('/api/v1/me/household', 'Gründen');
  await expect(page.getByRole('heading', {name: 'Zuhause'})).toBeVisible();
  await page.reload();
  await button('Gemeinschaften');
  await expect(page.getByRole('heading', {name: 'Zuhause'})).toBeVisible();
  await expect(page.getByText('Deine Rolle: Admin')).toBeVisible();
  await button('Einkaufsliste');
  await expect(page.getByRole('listitem')).toHaveCount(1);
  await expect(page.getByRole('listitem')).toContainText('Kaffee · 0,5 kg');
  await expect(page.getByRole('listitem')).toContainText('Mahlgrad prüfen');

  await button('Abmelden');
  await registerAndSignIn('Lisa');
  await button('Einkaufsliste');
  await expect(page.getByText('Deine persönliche Einkaufsliste ist leer.')).toBeVisible();
  await expect(page.getByRole('listitem')).toHaveCount(0);
  await button('Gemeinschaften');
  await expect(page.getByText('Du gehörst noch keinem Haushalt an.')).toBeVisible();
  await button('Abmelden');
  await expect(page.getByRole('heading', {name: 'Anmelden'})).toBeVisible();
  console.log('Privatliste ohne Haushalt, Gründung, Antwortverlust bei beiden Schreibvorgängen, Neuladen und Kontowechsel geprüft.');
} finally {
  await browser.close();
}
