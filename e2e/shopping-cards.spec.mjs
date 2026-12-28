import { test, expect } from '@playwright/test';
import AxeBuilder from '@axe-core/playwright';

function position(name, unit, common = false) {
  const members = common ? [[null,null,'ALL']] : [['Lisa','li','MEMBER'],['Alex','al','SELF']];
  return {id:name, name, unit, quantity:members.length,
    shares:members.map(([ownerName,membershipId,recipient],index) => ({
      id:name + index, name, unit, quantity:1, ownerName, membershipId, recipient
    }))};
}

for (const colorScheme of ['light','dark']) {
  test('#95 · Karten und Tastatur bei großer Schrift · ' + colorScheme, async ({page},info) => {
    await page.emulateMedia({colorScheme});
    const rows = [position('Marktoliven','Glas'),position('Brot','Stück'),position('Milch','Liter',true)];
    const json = body => route => route.fulfill({json:body});
    await page.route('**/api/v1/session',json({id:'550e8400-e29b-41d4-a716-446655440000',displayName:'Alex'}));
    await page.route('**/api/v1/me/household',json({name:'Zuhause',id:'home',role:'ADMIN'}));
    await page.route('**/api/v1/me/shopping-list/items',json([]));
    await page.route('**/home/shopping-list/positions',json(rows));
    await page.route('**/home/shopping-trips',json([]));
    await page.goto('/');
    const button = name => page.getByRole('button',{name,exact:true});
    await button('Einkaufsliste').click();
    await button('Gemeinschaftsliste').click();
    await expect(page.getByRole('article')).toHaveCount(3);
    await expect(button('Marktoliven für Lisa erhöhen')).toBeEnabled();
    await page.evaluate(() => document.fonts.ready);
    const path = info.outputPath('Einkaufsliste-' + colorScheme + '.png');
    await page.screenshot({path,fullPage:true});
    await info.attach('Einkaufsliste',{path,contentType:'image/png'});
    expect((await new AxeBuilder({page}).analyze()).violations.map(v=>v.id)).toEqual([]);
    await page.addStyleTag({content:'html {font-size:150%}'});
    const last = button('Neu laden');
    await button('Alle (3)').focus();
    for (let i=0;i<60 && !await last.evaluate(node=>node===document.activeElement);i++) {
      await page.keyboard.press('Tab');
    }
    await expect(last).toBeFocused();
    await expect(last).toBeInViewport({ratio:1});
    await expect(page.locator('.shopping-card').last()).toContainText('Offene Menge: 1 Liter');
    await button('Gemeinsamen Artikel hinzufügen').click();
    await expect(page.getByRole('dialog')).toBeVisible();
    await page.keyboard.press('Escape');
    await expect(page.getByRole('dialog')).toHaveCount(0);
  });
}

test('#98 · während der erneuten Prüfung bleibt ein entzogener Haushalt verborgen', async ({page}) => {
  const user = {id:'550e8400-e29b-41d4-a716-446655440000',displayName:'Alex'};
  const json = body => route => route.fulfill({json:body});
  await page.route('**/api/v1/session',json(user));
  await page.route('**/api/v1/me/household',json({name:'Zuhause',id:'home',role:'MEMBER'}));
  await page.route('**/api/v1/me/shopping-list/items',json([]));
  await page.route('**/home/shopping-list/positions',json([position('Brot','Stück')]));
  await page.route('**/home/shopping-trips',json([]));
  await page.goto('/');
  await page.getByRole('button',{name:'Einkaufsliste',exact:true}).click();
  await page.getByRole('button',{name:'Gemeinschaftsliste',exact:true}).click();
  const card = page.getByRole('article',{name:'Brot'});
  await expect(card).toBeVisible();
  const pending = Promise.withResolvers();
  await page.route('**/api/v1/session',route => pending.resolve(route));
  await page.route('**/api/v1/me/household',route => route.fulfill({status:204}));
  await page.evaluate(() => {
    Object.defineProperty(document,'hidden',{value:true,configurable:true});
    document.dispatchEvent(new Event('visibilitychange'));
    delete document.hidden;
    document.dispatchEvent(new Event('visibilitychange'));
  });
  const session = await pending.promise;
  await expect(page.getByText('Sitzung wird geprüft …')).toBeVisible();
  await expect(card).toHaveCount(0);
  await session.fulfill({json:user});
  await expect(page.getByText('Persönliche Artikel')).toBeVisible();
  await expect(page.getByRole('button',{name:'Gemeinschaftsliste'})).toHaveCount(0);
  await expect(card).toHaveCount(0);
});
