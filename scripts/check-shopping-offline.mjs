// Echter Integrationslauf mit zwei für diesen Test reservierten, abgemeldeten Android-Testgeräten.
import assert from 'node:assert/strict';
import {randomUUID} from 'node:crypto';
import {mkdir} from 'node:fs/promises';
import {join} from 'node:path';
import {setTimeout as pause} from 'node:timers/promises';
import {chromium,expect} from '@playwright/test';
import {shoppingDevice,checkShoppingRevocation} from './android-shopping-device.mjs';

const [serialA,serialB,apiPort,webPort,mailPort,evidence] = process.argv.slice(2);
assert.ok(serialA && serialB && serialA!==serialB && [apiPort,webPort,mailPort].every(v=>/^\d+$/.test(v)),
  'Aufruf: node scripts/check-shopping-offline.mjs <Android A> <Android B> <API-Port> <Vite-Port> <Mailpit-Port> [Belegordner]');
const adb = process.env.ADB ?? 'adb';
const web = 'http://127.0.0.1:'+webPort;
const mail = 'http://127.0.0.1:'+mailPort+'/api/v1/';
const api = 'http://127.0.0.1:'+apiPort+'/api/v1/';
const a=shoppingDevice(adb,serialA,apiPort,webPort);
const b=shoppingDevice(adb,serialB,apiPort,webPort);
const browser = await chromium.launch();
const page = await browser.newPage();
const button = name => page.getByRole('button',{name,exact:true}).click();
const input = (label,value) => page.getByLabel(label,{exact:true}).fill(value);
if (evidence) await Promise.all(['android','pc'].map(client=>mkdir(join(evidence,client),{recursive:true})));
function snapshot(device,name) { if (evidence) device.shot(join(evidence,'android',name+'.png')); }
async function request(method,path,body,headers,expected) {
  const res=await fetch(api+path,{method,headers:{'Content-Type':'application/json',...headers},
    body:body===undefined?undefined:JSON.stringify(body),signal:AbortSignal.timeout(20000)});
  if (expected !== undefined) { assert.equal(res.status,expected,method+' '+path); return; }
  assert.ok(res.ok,method+' '+path+' HTTP '+res.status);
  return res.status===204?null:res.json();
}
async function account(displayName,terms) {
  const email=randomUUID()+'@example.invalid', password=randomUUID().replaceAll('-','');
  await request('POST','users',{displayName,email,password,termsAccepted:true},{'Terms-Version':terms,'Idempotency-Key':randomUUID()});
  let code;
  for (let i=0;i<30 && !code;i++) {
    const inbox=await(await fetch(mail+'messages?limit=100')).json();
    const found=inbox.messages.find(m=>m.To.some(p=>p.Address===email));
    if (found) code=(await(await fetch(mail+'message/'+found.ID)).json()).Text.match(/\b\d{8}\b/)?.[0];
    if (!code) await pause(500);
  }
  assert.ok(code,'Bestätigungsmail fehlt.');
  await request('POST','email-verifications',{email,code});
  const {token}=await request('POST','session',{email,password},{'X-Client':'android'});
  const call=(method,path,body,key=false,status)=>request(method,path,body,{'X-Client':'android',
    Authorization:'Bearer '+token,...(key?{'Idempotency-Key':randomUUID()}:{})},status);
  return {email,password,call};
}
async function pcShared() {
  await page.reload();
  await button('Gemeinschaften');
  await button('Zur Gemeinschaftsliste');
}
async function showAndroidGroup(device,name,quantity) {
  await device.press('Positionen und Anteile zeigen');
  await device.see(name+' · '+quantity+' Glas · Anteile');
}
try {
  const {version}=await request('GET','terms');
  const admin=await account('QA Alex',version), member=await account('QA Lisa',version), outsider=await account('QA Toni',version);
  await page.goto(web); await input('E-Mail-Adresse',admin.email); await input('Passwort',admin.password);
  await button('Anmelden'); await button('Gemeinschaften'); await button('Haushalt gründen');
  await input('Haushaltsname','QA Markt'); await button('Gründen');
  await expect(page.getByRole('heading',{name:'QA Markt'})).toBeVisible();
  const home=(await admin.call('GET','me/household')).id;
  const invites='me/household/invitations';
  const link=await admin.call('POST',invites,{email:member.email},true);
  const spare=await admin.call('POST',invites,{email:outsider.email},true);
  assert.notEqual(link.invitation.id,spare.invitation.id);
  const token=link.linkPath.split('#')[1];
  await member.call('POST','invitations/accept',{token});
  const base='households/'+home+'/shopping-list/', trips='households/'+home+'/shopping-trips';
  await outsider.call('GET',base+'items',undefined,false,404);
  await admin.call('DELETE',invites+'/'+spare.invitation.id);
  const first=await admin.call('POST',base+'items',{name:'Oliven',quantity:1,unit:'Glas',recipient:'SELF'},true);
  const position=(await admin.call('GET',base+'positions')).find(p=>p.shares.some(r=>r.id===first.id));
  const second=await member.call('POST',base+'items',{name:'Oliven',quantity:1,unit:'Glas',recipient:'SELF',
    placement:'COMBINE',positionId:position.id},true);
  const bread=await admin.call('POST',base+'items',{name:'Brot',quantity:1,unit:'Stück',recipient:'ALL'},true);
  assert.deepEqual(await member.call('GET',trips),[]);
  await pcShared();
  const summary=page.locator('summary').filter({hasText:'Oliven'});
  await expect(summary).toHaveText(/2 Glas/);
  await Promise.all([a.login(member.email,member.password),b.login(admin.email,admin.password)]);
  await Promise.all([a.list(),b.list()]);
  await Promise.all([showAndroidGroup(a,'Oliven',2),showAndroidGroup(b,'Oliven',2)]);
  console.log('PC und beide Android-Instanzen zeigen zwei Gläser; beide Körbe sind unbegonnen.');

  a.offline();
  await a.press('Haken ändern · Oliven für QA Lisa');
  await a.press('Änderung speichern');
  await a.press('Bezeichnung ändern · Oliven');
  await a.fill('Gemeinsame Bezeichnung','Ladenoliven');
  await a.press('Änderung speichern'); await a.see('Ausstehende Änderungen: 2');
  a.cold();
  await a.see('Offline · Letzte synchronisierte Liste',false);
  await a.see('Brot für alle'); await a.see('Ladenoliven für QA Lisa · offen: 0 Glas · im eigenen Korb: 1');
  await a.see('Ausstehende Änderungen: 2'); snapshot(a,'iteration-8-kaltstart-liste');
  await a.press('Haken ändern · Ladenoliven für QA Lisa');
  await a.fill('Menge im Korb','0.5'); await a.press('Änderung speichern'); await a.see('im eigenen Korb: 0,5');
  await a.press('Haken ändern · Ladenoliven für QA Lisa');
  await a.fill('Menge im Korb','1'); await a.press('Änderung speichern'); await a.see('im eigenen Korb: 1');
  console.log('Flugmodus und Prozessstopp auf A: Brot, beide Empfänger, lokaler Name und Haken erhalten; Mengen 0,5 und 1 gespeichert.');

  await summary.click();
  await summary.locator('..').getByRole('button',{name:'Gemeinsame Bezeichnung ändern'}).click();
  await input('Gemeinsame Bezeichnung','Marktoliven'); await button('Änderung speichern');
  await expect(page.locator('summary').filter({hasText:'Marktoliven'})).toHaveText(/2 Glas/);
  await button('Einkauf starten');
  await page.getByRole('combobox',{name:'Artikel und Empfänger'}).selectOption(bread.id);
  await button('Menge im Korb speichern');
  const breadTrip=(await admin.call('GET',trips)).find(t=>t.mine);
  await button('Einkauf abschließen'); await button('Fertig');
  await expect(page.getByText('Dein Einkauf ist abgeschlossen.')).toBeVisible();
  await a.online();
  await a.see('Verworfener Wert: Ladenoliven',false);
  await a.see('Abgleich abgeschlossen.'); snapshot(a,'iteration-8-konflikt-abgleich');
  await a.see('Marktoliven · gemeinsam noch offen: 1 Glas');
  const glassTrip=(await member.call('GET',trips)).find(t=>t.mine);
  assert.deepEqual(glassTrip.items.map(i=>[i.itemId,i.quantity]),[[second.id,1]]);
  await a.press('Zur Übersicht');
  await a.list(); await a.press('Einkäufe öffnen'); await a.press('Einkauf abschließen'); await a.press('Fertig');
  await a.see('Dein Einkauf ist abgeschlossen.');
  await a.press('Positionen und Anteile zeigen'); await a.see('Marktoliven · 1 Glas · Anteile');
  b.cold(); await b.list(); await showAndroidGroup(b,'Marktoliven',1);
  await pcShared(); await expect(page.locator('summary')).toHaveCount(1); await expect(page.locator('summary')).toHaveText(/Marktoliven · 1 Glas/);
  if (evidence) await page.locator('summary').screenshot({path:join(evidence,'pc','iteration-8-pc-rest.png')});
  const ownedBread=await admin.call('GET',trips+'/'+breadTrip.id), ownedGlass=await member.call('GET',trips+'/'+glassTrip.id);
  assert.equal(ownedBread.status,'COMPLETED'); assert.equal(ownedGlass.status,'COMPLETED');
  assert.deepEqual(ownedBread.items.map(i=>[i.itemId,i.quantity]),[[bread.id,1]]);
  assert.deepEqual(ownedGlass.items.map(i=>[i.itemId,i.quantity]),[[second.id,1]]);
  await admin.call('GET',trips+'/'+glassTrip.id,undefined,false,404);
  await member.call('GET',trips+'/'+breadTrip.id,undefined,false,404);
  assert.deepEqual((await admin.call('GET',base+'items')).map(r=>[r.id,r.name,r.quantity]),[[first.id,'Marktoliven',1]]);
  console.log('Drei Oberflächen und PostgreSQL-Abfrage über die API: ein Glas Marktoliven übrig, Brot erledigt; getrennte Archive mit je einer Zeile, fremder Archivzugriff abgewiesen.');
  await checkShoppingRevocation(a,b,evidence && join(evidence,'android','iteration-8-kaltstart-entzug.png'));
  assert.deepEqual(await admin.call('GET',trips),[]);
  assert.deepEqual((await admin.call('GET',base+'items')).map(r=>[r.id,r.quantity]),[[first.id,1]]);
} finally {
  await a.online();
  await browser.close();
}
