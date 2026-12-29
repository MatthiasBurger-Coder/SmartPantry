// Nur mit einem eigens reservierten, abgemeldeten Android-Testprofil und synthetischem Backend.
import assert from 'node:assert/strict';
import {execFileSync,spawn} from 'node:child_process';
import {setTimeout as pause} from 'node:timers/promises';
import {chromium,expect} from '@playwright/test';
import {createServer} from 'vite';
import {shoppingDevice} from './android-shopping-device.mjs';
import {fixtureId,shoppingFixtures} from './shopping-fixtures.mjs';

const [serial,apiPort,webPort,mailPort,devicePort]=process.argv.slice(2);
assert.match(serial,/^emulator-\d+$/);
for (const port of [apiPort,webPort,mailPort,devicePort]) assert.match(port,/^\d{4,5}$/);
const adb=process.env.ADB ?? 'adb';
const device=shoppingDevice(adb,serial,apiPort,webPort);
const run=(...args)=>execFileSync(adb,['-s',serial,...args],{maxBuffer:16000000,timeout:20000});
const url=port=>'http://127.0.0.1:'+port;
const {request,account}=shoppingFixtures(url(apiPort)+'/api/v1/',url(mailPort)+'/api/v1/');
const counters={hints:0,reads:0};
const commits=[];
const server=await createServer({root:'apps/admin',server:{host:'127.0.0.1',port:Number(webPort),strictPort:true,
  proxy:{'/api':{target:url(apiPort),configure(proxy){
    proxy.on('proxyReq',(_,req)=>{
      if (req.url.includes('/sync/changes/')) counters.hints++;
      else if (req.method==='GET' && /shopping-(list|trips)/.test(req.url)) counters.reads++;
      if (req.url.endsWith('/shopping-trips/cards')) {
        const sample={start:performance.now()};
        req.sample=sample;
        commits.push(sample);
      }
    });
    proxy.on('proxyRes',(res,req)=>{
      if (req.sample) Object.assign(req.sample,{end:performance.now(),status:res.statusCode});
    });
  }}}}});
await server.listen();
const browser=await chromium.launch();
const page=await browser.newPage();
const button=name=>page.getByRole('button',{name,exact:true});
const open=page.getByRole('checkbox',{name:/Brot · 1 Stück/});
const held=page.getByRole('article',{name:/Brot im Korb/});
const take='Brot · 1 Stück in den Einkaufskorb legen';
const remove='Entfernen aus dem Korb · Brot';
// Erstes Pixelpaket nach dem Screenshot begrenzt die Aufnahmezeit. Der restliche
// Bildtransfer darf weder die Messung verlängern noch den API-Proxy blockieren.
async function frame() {
  const shot=spawn(adb,['-s',serial,'exec-out','screencap','-p'],{windowsHide:true,timeout:15000});
  const chunks=[];
  let time;
  for await (const chunk of shot.stdout) {
    time ??= performance.now();
    chunks.push(chunk);
  }
  const pixels=await page.evaluate(async png=>{
    const data=await fetch('data:image/png;base64,'+png);
    const bitmap=await createImageBitmap(await data.blob());
    const {width:w,height:h}=bitmap;
    const context=new OffscreenCanvas(w,h).getContext('2d');
    context.drawImage(bitmap,0,0);
    bitmap.close();
    const rgba=context.getImageData(0,Math.floor(h*.25),w,Math.floor(h*.63)).data;
    let sample='';
    for(let i=0;i<rgba.length;i+=16) sample+=String.fromCharCode(rgba[i]);
    return btoa(sample);
  },Buffer.concat(chunks).toString('base64'));
  return {time,pixels:Buffer.from(pixels,'base64')};
}
function distance(a,b) {
  let n=0;
  for(let i=0;i<a.length;i++) if(Math.abs(a[i]-b[i])>12) n++;
  return n;
}
async function pcAction(taking) {
  if (taking) await open.press('Space'); else await button('Entfernen').click();
  await expect(taking?held:open).toBeVisible();
}
async function measure(direction,action,visible) {
  const results=[];
  for(let i=0;i<20;i++) {
    const taking=i%2===0;
    const index=commits.length;
    await action(taking);
    const now=await visible(taking) ?? performance.now();
    const sample=commits[index];
    assert.equal(sample?.status,200);
    assert.equal(commits.length,index+1);
    // Der Commit liegt zwischen Beginn und Antwort. Die obere Grenze enthält den ganzen Serveraufruf.
    results.push([Math.round(sample.start),Math.round(sample.end),Math.round(now),Math.ceil(now-sample.start)]);
    await pause(120);
  }
  const passed=results.filter(r=>r[3]<=2000).length;
  console.log(direction,JSON.stringify(results),passed+'/20');
  if (passed<19) process.exitCode=1;
}
let forwarded=false;
try {
  run('reverse','--no-rebind','tcp:'+devicePort,'tcp:'+webPort);
  forwarded=true;
  const {version}=await request('GET','terms');
  const alex=await account('Alex',version), lisa=await account('Lisa',version);
  const home=await alex.call('POST','me/household',{name:'Testmarkt'},true);
  const invite=await alex.call('POST','me/household/invitations',{email:lisa.email},true);
  await lisa.call('POST','invitations/accept',{token:invite.linkPath.split('#')[1]});
  await alex.call('POST','households/'+fixtureId(home.id)+'/shopping-list/items',{name:'Brot',unit:'Stück',quantity:1,recipient:'ALL'},true);
  await page.goto(url(webPort));
  await page.getByLabel('E-Mail-Adresse').fill(alex.email);
  await page.getByLabel('Passwort',{exact:true}).fill(alex.password);
  await button('Anmelden').click();
  await button('Einkaufsliste').click();
  await button('Gemeinschaftsliste').click();
  await expect(open).toBeEnabled();
  const shopper=process.argv.includes('--same-account')?alex:lisa;
  device.start();
  await device.fill('E-Mail-Adresse',shopper.email);
  await device.fill('Passwort',shopper.password,true);
  await device.press('Anmelden');
  await device.list();
  const sameAccount=process.argv.includes('--same-account');
  await device.see(take,sameAccount);
  if (sameAccount) {
    await pcAction(true);
    await device.see(remove);
    await device.press(remove);
    await expect(open).toBeEnabled();
    await expect(held).toHaveCount(0);
    await button('Bezeichnung ändern · Brot').click();
    const draft=page.getByLabel('Gemeinsame Bezeichnung');
    await draft.fill('Entwurf');
    await page.context().setOffline(true);
    await expect(button('Änderung speichern')).toBeDisabled();
    await device.press('Bezeichnung ändern · Brot');
    await device.fill('Gemeinsame Bezeichnung','Vollkornbrot');
    await device.press('Änderung speichern');
    await device.see('Vollkornbrot · 1 Stück in den Einkaufskorb legen');
    await page.context().setOffline(false);
    await expect(page.getByRole('checkbox',{name:/Vollkornbrot/})).toBeVisible();
    await expect(draft).toHaveValue('Entwurf');
    await expect(button('Änderung speichern')).toBeEnabled();
    assert.equal((await alex.call('GET','households/'+fixtureId(home.id)+'/shopping-list/positions'))[0].name,'Vollkornbrot');
    console.log('Dasselbe Konto auf PC und Android: Rückgabe, Schreibsperre, aktueller Artikel und ungesendeter Entwurf geprüft.');
  } else {
    const empty=(await frame()).pixels;
    await pcAction(true);
    await device.see('Im Korb von Alex',false);
    const full=(await frame()).pixels;
    const gap=distance(empty,full);
    assert.ok(gap>500);
    await pcAction(false);
    await device.see(take,false);
    console.log('Beide Clients aktiv. Referenzen für Liste und Korb erfasst.');
    const before={...counters};
    const pcOnly=process.argv.includes('--pc-only');
    if (!pcOnly) {
      await pause(60000);
      console.log('Leerlauf 60 s',counters.hints-before.hints,'Hinweise',counters.reads-before.reads,'Datenabrufe');
      assert.equal(counters.reads,before.reads);
    }
    await measure('PC → Android',pcAction,async taking=>{
      const limit=performance.now()+8000;
      // Die Aufnahme kurz vor der Grenze starten. Zwei serielle ADB-Übertragungen
      // können selbst bei sichtbarem Ergebnis länger als das Messfenster dauern.
      await pause(Math.max(0,commits.at(-1).start+1450-performance.now()));
      for (;;) {
        const shot=await frame();
        if (distance(taking?full:empty,shot.pixels)<=gap*.22) return shot.time;
        assert.ok(performance.now()<limit,'Android-Bild weicht ab');
      }
    });
    if (!pcOnly) await measure('Android → PC',taking=>device.press(taking?take:remove),async taking=>{
      await expect(taking?held:open).toBeVisible({timeout:8000});
      await expect(taking?open:held).toHaveCount(0);
      await page.evaluate(()=>new Promise(done=>requestAnimationFrame(()=>requestAnimationFrame(()=>done(true)))));
    });
  }
} finally {
  if (forwarded) run('reverse','--remove','tcp:'+devicePort);
  await browser.close();
  await server.close();
}
