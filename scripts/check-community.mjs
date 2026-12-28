// Chromium mit isoliertem Vite-Proxy, PostgreSQL-Backend und Mailpit.
import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';
import { mkdir } from 'node:fs/promises';
import { join } from 'node:path';
import { setTimeout as pause } from 'node:timers/promises';
import { chromium, expect } from '@playwright/test';
import AxeBuilder from '@axe-core/playwright';

const [webPort, mailPort] = process.argv.slice(2).map(Number);
assert.ok([webPort, mailPort].every(port => Number.isInteger(port) && port > 0 && port <= 65535),
  'Aufruf: node scripts/check-community.mjs <Vite-Port> <Mailpit-Port>');
const web = 'http://127.0.0.1:' + webPort;
const mail = 'http://127.0.0.1:' + mailPort + '/api/v1/';
const roleOnly = process.argv.includes('--roles-only');
const evidence = process.argv[4] === '--roles-only' ? undefined : process.argv[4];
if (evidence) await mkdir(evidence, {recursive:true});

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

async function checkCommunity(browser) {
  const adminPage = await (await browser.newContext()).newPage();
  let page = adminPage;
  page.setDefaultTimeout(10000);
  const button = name => page.getByRole('button', { name, exact: true }).click();
  const field = (name, value) => page.getByLabel(name, { exact: true }).fill(value);
  const action = name => page.getByRole('button',{name,exact:true});
  async function byKeyboard(control, key = 'Enter') {
    await expect(control).toBeVisible();
    for (let i = 0; i < 80; i++) {
      if (await control.evaluate(node => document.activeElement === node)) {
        await page.keyboard.press(key);
        return;
      }
      await page.keyboard.press('Tab');
    }
    throw Error('Bedienelement per Tab nicht erreichbar.');
  }
  async function screenshot(name) {
    if (evidence) await page.locator('.community-panel .sp-card').screenshot({path:join(evidence,name),animations:'disabled'});
  }

  async function registerAndSignIn(name, email = randomUUID() + '@example.invalid', invited = false) {
    const password = randomUUID();
    await button('Konto erstellen');
    await field('Anzeigename', name);
    await field('E-Mail-Adresse', email);
    await field('Passwort', password);
    await page.getByRole('checkbox').check();
    const registration = page.waitForResponse(response => response.url().endsWith('/api/v1/users'));
    await button('Konto erstellen');
    const result = await registration;
    assert.ok(result.ok(),'Registrierung fehlgeschlagen: HTTP ' + result.status());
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
  await page.getByRole('link',{name:'Verbindung prüfen'}).click();
  await expect(page.getByRole('status')).toHaveText('Server bereit');
  await button('Zurück zur Anmeldung');
  await expect(page.getByLabel('E-Mail-Adresse')).toBeVisible();
  await registerAndSignIn('Alex');
  await page.goto(web + '/diagnose?test=1#status');
  await button('Zurück zur Anmeldung');
  await expect(page).toHaveURL(web + '/');
  await expect(page.getByText('Die Kacheln und Vorschauen zeigen Beispieldaten.')).toBeVisible();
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

  async function addShared(name, recipient, combine = false) {
    const matches = page.getByRole('article').filter({hasText:name});
    if (combine) await expect(matches.first()).toBeVisible();
    const previousCount = await matches.count();
    await button('Gemeinsamen Artikel hinzufügen');
    await field('Artikelname', name);
    await field('Einheit', 'Stück');
    await page.getByRole('combobox', {name:'Bedarf', exact:true}).selectOption(recipient);
    await button('Hinzufügen');
    if (combine) {
      await button('Menge zusammenfassen');
      await expect(matches).toHaveCount(previousCount);
      const summary = matches.locator('summary');
      await expect(summary).toContainText('2 Stück');
      if (!await matches.locator('details').evaluate(details => details.open)) await byKeyboard(summary);
      await expect(matches.getByText(/Lisa · Offene Menge/)).toBeVisible();
      await expect(matches.getByText(/Alex · Offene Menge/)).toBeVisible();
    } else await expect(matches).toHaveCount(previousCount + 1);
  }
  await addShared('Brot', 'SELF');
  await addShared('Milch', 'ALL');
  await button('Persönlich');
  await expect(page.getByRole('listitem')).toHaveCount(1);
  await expect(page.getByRole('listitem')).toContainText('Brot');
  await expect(page.getByRole('listitem')).toContainText('Lisas Zuhause');
  page = adminPage;
  await button('Gemeinschaften');
  await button('Neu laden');
  await expect(page.getByRole('region',{name:'Haushaltsmitglieder'}).getByText('Lisa',{exact:true})).toBeVisible();
  await expect(page.getByRole('heading',{name:'Wohnung'})).toBeVisible();
  // Ein drittes Konto erfasst stellvertretend und erhält dadurch keine Rechte an Lisas Glas.
  const creatorEmail = randomUUID() + '@example.invalid';
  const writerLink = await issueLink(creatorEmail);
  const writerContext = await browser.newContext();
  page = await writerContext.newPage();
  await page.goto(writerLink);
  await registerAndSignIn('Sam',creatorEmail,true);
  await button('Beitreten');
  await button('Zur Gemeinschaftsliste');
  await button('Gemeinsamen Artikel hinzufügen');
  await field('Artikelname','Einmachglas');
  await field('Einheit','Stück');
  await page.getByLabel('Bedarf',{exact:true}).selectOption('MEMBER');
  await page.getByLabel('Für welches Mitglied?').selectOption({label:'Lisa'});
  await button('Hinzufügen');
  const assignedRow = () => page.getByRole('article').filter({hasText:'Einmachglas'});
  await expect(assignedRow().getByText(/Lisa · Offene Menge/)).toBeVisible();
  await expect(assignedRow().getByRole('button',{name:'Einmachglas für Lisa · offene Menge ändern'})).toHaveCount(0);
  await expect(assignedRow().getByRole('button',{name:'Entfernen · Einmachglas'})).toHaveCount(0);
  await button('Persönlich');
  await expect(page.getByText('Deine persönliche Einkaufsliste ist leer.')).toBeVisible();
  page = memberPage;
  await button('Neu laden');
  await expect(page.getByRole('listitem').filter({hasText:'Einmachglas'})).toBeVisible();
  await button('Gemeinschaftsliste');
  await assignedRow().getByRole('button',{name:'Einmachglas für Lisa · offene Menge ändern'}).click();
  await field('Neue offene Menge','2');
  await button('Änderung speichern');
  await expect(assignedRow().locator('summary')).toContainText('2 Stück');
  page = adminPage;
  await button('Zur Gemeinschaftsliste');
  await assignedRow().getByRole('button',{name:'Einmachglas für Lisa · offene Menge ändern'}).click();
  await field('Neue offene Menge','3');
  await button('Änderung speichern');
  await expect(assignedRow().locator('summary')).toContainText('3 Stück');
  await assignedRow().getByRole('button',{name:'Entfernen · Einmachglas'}).click();
  await button('Entfernen bestätigen');
  await expect(assignedRow()).toHaveCount(0);
  await writerContext.close();
  await button('Gemeinschaften');
  await button('Sam entfernen');
  await button('Entfernen bestätigen');
  await expect(page.getByRole('region',{name:'Haushaltsmitglieder'}).getByText('Sam',{exact:true})).toHaveCount(0);
  if (roleOnly) {
    console.log('Rollenmatrix mit drei getrennten Chromium-Sitzungen und echtem Backend bestätigt.');
    return;
  }
  await button('Einkaufsliste');
  await expect(page.getByRole('listitem')).toHaveCount(1);
  await expect(page.getByText('14 Produkte')).toHaveCount(0);
  const share = action('Auf die Gemeinschaftsliste verschieben');
  await byKeyboard(share);
  await expect(action('Abbrechen')).toBeFocused();
  await page.keyboard.press('Enter');
  await expect(share).toBeFocused();
  await byKeyboard(share);
  await byKeyboard(action('Verschieben bestätigen'));
  await expect(page.getByText('Der Artikel wurde geteilt.')).toBeVisible();
  await button('Gemeinschaftsliste');
  await expect(page.getByRole('article')).toHaveCount(3);
  await expect(page.getByText('Für alle', {exact:true})).toBeVisible();
  await expect(page.getByText('Private Notiz: Mahlgrad prüfen')).toHaveCount(0);
  assert.deepEqual((await new AxeBuilder({page}).analyze()).violations.map(v => v.id), []);
  await page.getByRole('article').filter({hasText:'Kaffee'}).getByRole('button',{name:/Auf private Liste · Kaffee/}).click();
  await button('Verschieben bestätigen');
  await expect(page.getByRole('article')).toHaveCount(2);
  await button('Persönlich');
  await expect(page.getByRole('listitem')).toContainText('Mahlgrad prüfen');
  await expect(page.getByText('Privat',{exact:true})).toBeVisible();
  async function sharedList() {
    await button('Gemeinschaften');
    await button('Zur Gemeinschaftsliste');
    await expect(page.getByRole('heading', {name:'Einkäufe'})).toBeVisible();
  }
  const selectDemand = (name, owner) => page.getByRole('combobox', {name:'Artikel und Empfänger'})
    .selectOption({label:name + ' · für ' + owner + ' · 1 Stück'});
  await sharedList();
  await addShared('Glas', 'SELF');
  page = memberPage;
  await sharedList();
  await addShared('Glas', 'SELF', true);
  const glasses = page.getByRole('article').filter({hasText:'Glas'});
  await expect(page.getByText('Für alle',{exact:true})).toBeVisible();
  await screenshot('gemeinschaftsliste.png');
  await button('Für Lisa');
  await field('Artikel suchen',' GLA ');
  await expect(page.getByRole('article')).toHaveCount(1);
  await expect(glasses).toContainText('Alex · Offene Menge');
  await glasses.locator('summary').click();
  await expect(glasses.getByText(/Alex · Offene Menge/)).toBeHidden();
  await glasses.locator('summary').click();
  await glasses.getByRole('checkbox').click();
  await button('Abbrechen');
  await expect(action('Einkauf starten')).toBeVisible();
  await button('Für alle');
  await expect(page.getByText('Keine passenden Artikel.')).toBeVisible();
  await field('Artikel suchen','');
  await expect(page.getByRole('article')).toHaveAccessibleName('Milch');
  await button('Alle (3)');
  const correct = glasses.getByRole('button',{name:'Glas für Lisa · offene Menge ändern'});
  await byKeyboard(correct);
  await expect(page.getByLabel('Neue offene Menge')).toBeFocused();
  await byKeyboard(action('Abbrechen'));
  await expect(correct).toBeFocused();
  await byKeyboard(correct);
  await field('Neue offene Menge','2');
  await byKeyboard(action('Änderung speichern'));
  await expect(glasses.locator('summary')).toContainText('3 Stück');
  await glasses.getByRole('button',{name:'Glas für Lisa · offene Menge ändern'}).click();
  await field('Neue offene Menge','1');
  await button('Änderung speichern');
  await expect(glasses.locator('summary')).toContainText('2 Stück');
  await glasses.getByRole('button',{name:/Bezeichnung ändern · Glas/}).click();
  await field('Gemeinsame Bezeichnung','Glasware');
  await button('Änderung speichern');
  await expect(glasses.locator('summary')).toContainText('Glasware');
  await glasses.getByRole('button',{name:/Bezeichnung ändern · Glas/}).click();
  await field('Gemeinsame Bezeichnung','Glas');
  await button('Änderung speichern');
  await expect(glasses.locator('summary')).toHaveText(/Glas.*2 Stück/);
  await button('Einkauf starten');
  const bread = page.getByRole('checkbox',{name:'Brot · Anteil für meinen Einkauf auswählen'});
  await bread.click();
  await selectDemand('Brot', 'Lisa');
  await button('Menge im Korb speichern');
  await expect(page.getByText('Brot · 1 Stück für Lisa · von dir abgehakt')).toBeVisible();
  await expect(bread).toBeChecked();
  {
    // Playwright emuliert den Fokus. Hier den Sichtbarkeitswechsel deterministisch auslösen.
    const visibility = hidden => page.evaluate(value => {
      if (value) Object.defineProperty(document,'hidden',{value:true,configurable:true});
      else delete document.hidden;
      document.dispatchEvent(new Event('visibilitychange'));
    },hidden);
    for (let i=0;i<2;i++) {
      await visibility(true);
      await expect(page.getByText('Sitzung wird geprüft …')).toBeAttached();
      const session = page.waitForResponse('**/api/v1/session');
      await visibility(false);
      assert.equal((await session).status(),200);
      await expect(bread).toBeChecked();
    }
    await bread.click();
    await selectDemand('Brot', 'Lisa');
    await button('Haken zurücknehmen');
    await expect(bread).not.toBeChecked();
    await button('Einkäufe aktualisieren');
    await expect(bread).toBeVisible();
    await expect(bread).not.toBeChecked();
    await bread.click();
    await selectDemand('Brot', 'Lisa');
    await button('Menge im Korb speichern');
    await expect(bread).toBeChecked();
  }
  page = adminPage;
  await sharedList();
  await expect(page.getByText('Brot · 1 Stück für Lisa · von Lisa abgehakt')).toBeVisible();
  await button('Einkauf starten');
  await selectDemand('Glas', 'Lisa');
  await button('Menge im Korb speichern');
  await button('Haken zurücknehmen');
  await expect(page.getByText('Dein Korb ist leer.')).toBeVisible();
  await button('Menge im Korb speichern');
  await expect(page.getByText('Glas · 1 Stück für Lisa · von dir abgehakt')).toBeVisible();
  page = memberPage;
  await selectDemand('Glas', 'Lisa');
  await button('Menge im Korb speichern');
  await expect(page.getByRole('alert')).toContainText('belegt');
  await expect(page.getByText('Glas · 1 Stück für Lisa · von Alex abgehakt')).toBeVisible();
  page = adminPage;
  await button('Gemeinschaften');
  await button('Haushalt auflösen');
  const lisaReview=page.getByRole('group',{name:'Einkauf von Lisa'});
  await expect(lisaReview.getByLabel(/Gekaufte Menge · Brot/)).toBeVisible();
  await byKeyboard(lisaReview.getByRole('button',{name:'Alle Haken freigeben'}));
  await expect(page.getByRole('button',{name:'Auflösung bestätigen'})).toBeDisabled();
  await button('Abbrechen');
  await button('Zur Gemeinschaftsliste');
  await byKeyboard(action('Einkauf abschließen'));
  await expect(page.getByRole('group',{name:'Auswahl prüfen'})).toBeVisible();
  await expect(page.getByRole('checkbox',{name:'Glas für Lisa abschließen'})).toBeFocused();
  await screenshot('abschlusspruefung.png');
  assert.deepEqual((await new AxeBuilder({page}).analyze()).violations.map(v => v.id), []);
  await byKeyboard(action('Abbrechen'));
  await expect(action('Einkauf abschließen')).toBeFocused();
  await byKeyboard(action('Einkauf abschließen'));
  let firstCompletion;
  await page.route('**/shopping-trips/*/complete', async route => {
    const response = await route.fetch();
    assert.equal(response.status(),200);
    firstCompletion = (await response.json()).id;
    await route.abort();
  }, {times:1});
  await byKeyboard(action('Fertig'));
  await expect(page.getByRole('alert')).toBeVisible();
  const repeated = page.waitForResponse(response => response.url().endsWith('/complete'));
  await button('Fertig');
  assert.equal((await (await repeated).json()).id, firstCompletion);
  await expect(page.getByText('Dein Einkauf ist abgeschlossen.')).toBeVisible();
  await expect(page.getByRole('article').filter({hasText:'Glas'})).toHaveCount(1);
  await expect(page.getByRole('article').filter({hasText:'Glas'})).toContainText('Alex · Offene Menge');
  await expect(page.getByText('Brot · 1 Stück für Lisa · von Lisa abgehakt')).toBeVisible();
  page = memberPage;
  await sharedList();
  await button('Einkauf verwerfen');
  await button('Verwerfen bestätigen');
  await expect(page.getByText('Einkauf verworfen. Die Mengen stehen wieder zur Verfügung.')).toBeVisible();
  page = adminPage;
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
  await button('Benachrichtigungen');
  await expect(page.getByText('Du hast keine Hinweise.')).toBeVisible();
  await button('Abmelden');
  await expect(page.getByRole('heading', {name: 'Anmelden'})).toBeVisible();
  page = adminPage;
  await button('Übersicht');
  await page.getByRole('button',{name:'Benachrichtigungen',exact:true}).focus();
  await page.keyboard.press('Enter');
  await expect(page.getByRole('heading',{name:'Benachrichtigungen'})).toBeFocused();
  await expect(page.getByText('Offene Mengen prüfen')).toBeVisible();
  assert.deepEqual((await new AxeBuilder({page}).analyze()).violations.map(v => v.id), []);
  await button('Gemeinschaftsliste ansehen');
  await expect(page.getByRole('heading',{name:'Wohnung'})).toBeVisible();
  await button('Gemeinschaften');
  await button('Haushalt auflösen');
  await button('Abbrechen');
  await expect(page.getByRole('heading',{name:'Wohnung'})).toBeVisible();
  await button('Haushalt auflösen');
  await button('Auflösung bestätigen');
  await expect(page.getByText('Du gehörst noch keinem Haushalt an.')).toBeVisible();
  await button('Einkaufsliste');
  await expect(page.getByRole('listitem').filter({hasText:'Kaffee'})).toContainText('Mahlgrad prüfen');
  await expect(page.getByRole('listitem').filter({hasText:'Glas'})).toContainText('Privat');
  await expect(page.getByRole('listitem').filter({hasText:'Milch'})).toHaveCount(0);
  await button('Übersicht');
  await button('Benachrichtigungen');
  await expect(page.getByText('Das Ziel ist nicht mehr verfügbar.')).toBeVisible();
  await expect(page.getByRole('button',{name:'Gemeinschaftsliste ansehen'})).toHaveCount(0);
  const secondTab = await page.context().newPage();
  await secondTab.goto(web);
  await secondTab.getByRole('button',{name:'Abmelden',exact:true}).click();
  await expect(secondTab.getByRole('heading',{name:'Anmelden'})).toBeVisible();
  await expect(page.getByRole('heading',{name:'Anmelden'})).toBeVisible();
  await expect(page.getByText('Offene Mengen prüfen')).toHaveCount(0);
  await page.reload();
  await expect(page.getByRole('heading',{name:'Anmelden'})).toBeVisible();
  console.log('Haushalt und Einladungen, Privat-/Gemeinschaftslisten, parallele Einkäufe, Abschluss mit Antwortverlust, Entfernung, Austritt, Auflösung und kontogebundene Hinweise in Chromium geprüft.');
}

const browser = await chromium.launch();
try {
  await checkCommunity(browser);
} finally {
  await browser.close();
}
