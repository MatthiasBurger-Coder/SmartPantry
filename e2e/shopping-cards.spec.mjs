import { test, expect } from '@playwright/test';
import { emptyOverview } from '../apps/admin/src/overviewFixture.js';
import AxeBuilder from '@axe-core/playwright';

test.beforeEach(async ({ page }) => {
  await page.route('**/api/v1/me/overview', route => route.fulfill({ json: emptyOverview }));
});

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
    await page.route('**/home/shopping-list/sync',json({positions:rows,trips:[],membershipId:'me',revision:1}));
    await page.route('**/home/shopping-list/sync/changes/me',json({revision:1}));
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
    const last = button('Entfernen · Milch');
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
