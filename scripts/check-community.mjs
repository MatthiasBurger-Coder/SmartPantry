// Chromium mit isoliertem Vite-Proxy, PostgreSQL-Backend und Mailpit.
import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';
import { setTimeout as pause } from 'node:timers/promises';
import { chromium, expect } from '@playwright/test';
import AxeBuilder from '@axe-core/playwright';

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
  const adminPage = await (await browser.newContext()).newPage();
  let page = adminPage;
  page.setDefaultTimeout(10000);
  const button = name => page.getByRole('button', { name, exact: true }).click();
  const field = (name, value) => page.getByLabel(name, { exact: true }).fill(value);

  async function registerAndSignIn(name, email = randomUUID() + '@example.invalid', invited = false) {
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
    await expect(page.getByRole('heading', { name: invited ? 'Einladung zum Haushalt' : 'Guten Morgen, ' + name + '!' })).toBeVisible();
    return {email,password};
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

  await button('Gemeinschaften');
  await button('Gemeinsamen Namen ändern');
  await field('Gemeinsamer Haushaltsname', 'Wohnung');
  await button('Namen speichern');
  await expect(page.getByRole('heading', {name:'Wohnung'})).toBeVisible();
  const lisaEmail = randomUUID() + '@example.invalid';
  async function issueLink(email) {
    await button('Mitglied einladen');
    await field('E-Mail-Adresse der eingeladenen Person', email);
    await button('Einladung erstellen');
    await expect(page.getByRole('button', {name:'Mitglied einladen'})).toBeVisible();
    return page.getByLabel('Einladungslink', {exact:true}).inputValue();
  }
  await issueLink('falsch-' + lisaEmail);
  await button('Einladung bearbeiten');
  await field('E-Mail-Adresse der eingeladenen Person', lisaEmail);
  await button('Änderung speichern');
  await expect(page.getByRole('listitem').filter({hasText:lisaEmail})).toHaveCount(1);
  await expect(page.getByRole('button', {name:'Mitglied einladen'})).toBeVisible();
  const corrected = await page.getByLabel('Einladungslink').inputValue();
  await page.context().grantPermissions(['clipboard-read','clipboard-write'], {origin:web});
  await button('Link kopieren');
  await expect(page.getByText('Einladungslink kopiert.')).toBeVisible();
  assert.ok(await page.evaluate(async () => (await navigator.clipboard.readText()) ===
    document.querySelector('input[readonly]').value));
  await page.evaluate(() => navigator.clipboard.writeText(''));
  await button('Widerrufen');
  await expect(page.getByText('Keine offenen Einladungen.')).toBeVisible();
  const valid = await issueLink(lisaEmail);
  const other = await issueLink(lisaEmail);
  assert.ok(valid !== other && valid !== corrected);
  assert.deepEqual((await new AxeBuilder({page}).analyze()).violations.map(v => v.id), []);

  const memberPage = await (await browser.newContext()).newPage();
  memberPage.setDefaultTimeout(10000);
  page = memberPage;
  await page.goto(corrected);
  await registerAndSignIn('Lisa', lisaEmail, true);
  await expect(page.getByRole('alert')).toContainText('ungültig');
  await button('Zurück');
  await button('Gemeinschaften');
  await expect(page.getByText('Du gehörst noch keinem Haushalt an.')).toBeVisible();
  await page.goto(valid);
  await expect(page.getByText('Wohnung', {exact:true})).toBeVisible();
  await button('Ablehnen');
  await button('Gemeinschaften');
  await expect(page.getByText('Du gehörst noch keinem Haushalt an.')).toBeVisible();
  await page.goto(valid);
  await button('Beitreten');
  await expect(page.getByText('Deine Rolle: Mitglied')).toBeVisible();
  await expect(page.getByRole('button',{name:'Mitglied einladen'})).toHaveCount(0);
  await button('Persönlichen Namen ändern');
  await field('Mein Haushaltsname (optional)', 'Lisas Zuhause');
  await button('Namen speichern');
  await expect(page.getByRole('heading',{name:'Lisas Zuhause'})).toBeVisible();
  await page.goto(other);
  await expect(page.getByRole('alert')).toContainText('ungültig');
  await button('Zurück');
  await button('Einkaufsliste');
  await expect(page.getByText('Deine persönliche Einkaufsliste ist leer.')).toBeVisible();
  await button('Gemeinschaftsliste');
  await expect(page.getByText('Die Gemeinschaftsliste ist leer.')).toBeVisible();

  async function addShared(name, recipient) {
    await button('Gemeinsamen Artikel hinzufügen');
    await field('Artikelname', name);
    await field('Einheit', 'Stück');
    await page.getByRole('combobox', {name:'Bedarf', exact:true}).selectOption(recipient);
    await button('Hinzufügen');
    await expect(page.getByRole('listitem').filter({hasText:name})).toHaveCount(1);
  }
  await addShared('Brot', 'SELF');
  await addShared('Milch', 'ALL');
  await button('Persönlich');
  await expect(page.getByRole('listitem')).toHaveCount(1);
  await expect(page.getByRole('listitem')).toContainText('Brot');
  await expect(page.getByRole('listitem')).toContainText('Lisas Zuhause');
  page = adminPage;
  await button('Neu laden');
  await expect(page.getByRole('region',{name:'Haushaltsmitglieder'}).getByText('Lisa',{exact:true})).toBeVisible();
  await expect(page.getByRole('heading',{name:'Wohnung'})).toBeVisible();
  await button('Einkaufsliste');
  await expect(page.getByRole('listitem')).toHaveCount(1);
  await button('Auf die Gemeinschaftsliste verschieben');
  await button('Verschieben bestätigen');
  await expect(page.getByText('Der Artikel wurde geteilt.')).toBeVisible();
  await button('Gemeinschaftsliste');
  await expect(page.getByRole('listitem')).toHaveCount(3);
  await expect(page.getByText('Für alle', {exact:true})).toBeVisible();
  await expect(page.getByText('Private Notiz: Mahlgrad prüfen')).toHaveCount(0);
  assert.deepEqual((await new AxeBuilder({page}).analyze()).violations.map(v => v.id), []);
  await page.getByRole('listitem').filter({hasText:'Kaffee'}).getByRole('button',{name:'Zurück auf meine private Liste'}).click();
  await button('Verschieben bestätigen');
  await expect(page.getByRole('listitem')).toHaveCount(2);
  await button('Persönlich');
  await expect(page.getByRole('listitem')).toContainText('Mahlgrad prüfen');
  await expect(page.getByText('Privat',{exact:true})).toBeVisible();
  await button('Gemeinschaften');
  await button('Lisa entfernen');
  await button('Entfernen bestätigen');
  await expect(page.getByRole('region',{name:'Haushaltsmitglieder'}).getByText('Lisa',{exact:true})).toHaveCount(0);
  page = memberPage;
  await page.reload();
  await button('Einkaufsliste');
  await expect(page.getByRole('listitem')).toHaveCount(1);
  await expect(page.getByRole('listitem')).toContainText('Brot');
  await expect(page.getByText('Privat',{exact:true})).toBeVisible();
  await button('Gemeinschaften');
  await expect(page.getByText('Du gehörst noch keinem Haushalt an.')).toBeVisible();
  page = adminPage;
  const again = await issueLink(lisaEmail);
  page = memberPage;
  await page.goto(again);
  await button('Beitreten');
  await button('Haushalt verlassen');
  await button('Austritt bestätigen');
  await expect(page.getByText('Du gehörst noch keinem Haushalt an.')).toBeVisible();
  await page.goto(again);
  await expect(page.getByRole('alert')).toContainText('ungültig');
  await button('Zurück');
  await button('Abmelden');
  await expect(page.getByRole('heading', {name: 'Anmelden'})).toBeVisible();
  console.log('Haushaltsnamen und Rollen, Einladungsbeitritt, Privat-/Gemeinschaftslisten, Kontotrennung, Entfernung und Austritt in Chromium geprüft.');
} finally {
  await browser.close();
}
