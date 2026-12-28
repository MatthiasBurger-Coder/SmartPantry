import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';
import { pathToFileURL } from 'node:url';
import { setTimeout as pause } from 'node:timers/promises';
import { chromium, expect } from '@playwright/test';

export async function reviewFixture(webPort, mailPort) {
  const web = 'http://127.0.0.1:' + Number(webPort), mail = 'http://127.0.0.1:' + Number(mailPort);
  const password = randomUUID().replaceAll('-','');
  async function api(actor,path,method='GET',body,key=false) {
    const response = await fetch(web+'/api/v1/'+path,{method,headers:{'Content-Type':'application/json',
      'X-Client':'android',...(actor ? {Authorization:'Bearer '+actor.token} : {}),...(key ? {'Idempotency-Key':randomUUID()} : {})},
      body:body === undefined ? undefined : JSON.stringify(body)});
    assert.ok(response.ok,method+' '+path+' '+response.status);
    return response.status===204 ? null : response.json();
  }
  const {version} = await api(null,'terms');
  async function account(name) {
    const email = randomUUID()+'@example.invalid';
    const response = await fetch(web+'/api/v1/users',{method:'POST',headers:{'Content-Type':'application/json','Terms-Version':version,
      'Idempotency-Key':randomUUID()},body:JSON.stringify({displayName:name,email,password,termsAccepted:true})});
    assert.equal(response.status,201);
    let code;
    for(let i=0;i<60&&!code;i++) {
      const {messages}=await (await fetch(mail+'/api/v1/messages?limit=100')).json();
      const letter=messages.find(row=>row.To.some(to=>to.Address===email));
      if(letter) code=(await (await fetch(mail+'/api/v1/message/'+letter.ID)).json()).Text.match(/\b\d{8}\b/)?.[0];
      if(!code) await pause(250);
    }
    assert.ok(code); await api(null,'email-verifications','POST',{email,code});
    return {email,...await api(null,'session','POST',{email,password})};
  }
  const alex=await account('Alex'), lisa=await account('Lisa'), bea=await account('Bea');
  const home=await api(alex,'me/household','POST',{name:'Prüfhaushalt'},true);
  for(const person of [lisa,bea]) {
    const invite=await api(alex,'me/household/invitations','POST',{email:person.email},true);
    await api(person,'invitations/accept','POST',{token:invite.linkPath.split('#')[1]});
  }
  const root='households/'+home.id, membership=(await api(lisa,'me/household/details')).membershipId;
  const newlyCreated=async (actor,name,quantity,assignment)=>api(actor,root+'/shopping-list/items','POST',
    {name,unit:'Stück',quantity,...assignment},true);
  const glass=await newlyCreated(alex,'Glas',3,{recipient:'MEMBER',membershipId:membership});
  const bread=await newlyCreated(bea,'Brot',1,{recipient:'SELF'});
  const milk=await newlyCreated(alex,'Milch',1,{recipient:'ALL'});
  for(const [person,article] of [[lisa,glass],[bea,bread],[alex,milk]]) {
    const trip=await api(person,root+'/shopping-trips','POST',undefined,true);
    await api(person,root+'/shopping-trips/'+trip.id+'/items/'+article.id,'PUT',{quantity:1,version:trip.version});
  }
  return {web,api,home,alex,lisa,bea,password,root};
}

async function browserRun(webPort,mailPort) {
  const {web,api,root,alex,lisa,bea,password}=await reviewFixture(webPort,mailPort);
  const browser=await chromium.launch();
  try {
    const page=await browser.newPage();
    const press=label=>page.getByRole('button',{name:label,exact:true}).click();
    await page.goto(web); await page.getByLabel('E-Mail-Adresse',{exact:true}).fill(alex.email);
    await page.getByLabel('Passwort',{exact:true}).fill(password); await press('Anmelden'); await press('Gemeinschaften');
    await press('Lisa entfernen'); await press('Entfernen bestätigen');
    await expect(page.getByText('Mitglied entfernt.',{exact:true})).toBeVisible();
    assert.equal((await api(lisa,'me/shopping-list/items'))[0].quantity,2);
    await press('Einkäufe ausgeschiedener Mitglieder prüfen'); await press('Alles gekauft'); await press('Einkauf bestätigen');
    await expect(page.getByText('Einkauf geprüft.',{exact:true})).toBeVisible();
    assert.equal((await api(alex,root+'/shopping-list/items')).find(row=>row.name==='Glas').quantity,2);
    await press('Haushalt auflösen');
    const basket=name=>page.getByRole('group',{name:'Einkauf von '+name,exact:true});
    await basket('Bea').getByRole('button',{name:'Alle Haken freigeben'}).click(); await press('Abbrechen');
    assert.equal((await api(alex,root+'/shopping-trips')).length,2);
    await press('Haushalt auflösen');
    await basket('Bea').getByRole('button',{name:'Alle Haken freigeben'}).click();
    await basket('Alex').getByRole('button',{name:'Alles gekauft'}).click();
    await press('Auflösung bestätigen');
    await expect(page.getByText('Du gehörst noch keinem Haushalt an.')).toBeVisible();
    assert.deepEqual((await api(bea,'me/shopping-list/items')).map(row=>[row.name,row.quantity]),[['Brot',1]]);
    assert.deepEqual((await api(alex,'me/shopping-list/items')).map(row=>[row.name,row.quantity]),[['Glas',2]]);
    for(const [actor,kind] of [[bea,'PURCHASE_RELEASED'],[alex,'PURCHASE_BOUGHT']]) {
      const notices=await api(actor,'me/notifications'); const own=notices.filter(row=>row.kind===kind);
      assert.equal(own.length,1); assert.equal(own[0].householdId,null);
    }
    await press('Benachrichtigungen'); await expect(page.getByText('Entscheidung zu deinem Einkauf')).toBeVisible();
    await expect(page.getByRole('button',{name:'Gemeinschaftsliste ansehen'})).toHaveCount(0);
    console.log('Chromium: Entfernung, Privatkopie, Adminprüfung, Abbruch, Auflösung und zielloser Kaufhinweis bestanden.');
  } finally {await browser.close();}
}
if(process.argv[1] && import.meta.url===pathToFileURL(process.argv[1]).href)
  await browserRun(...process.argv.slice(2));
