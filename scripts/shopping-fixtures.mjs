import assert from 'node:assert/strict';
import {randomUUID} from 'node:crypto';
import {setTimeout as pause} from 'node:timers/promises';

export function fixtureId(value) {
  assert.match(value,/^[a-f0-9]{8}-[a-f0-9]{4}-[a-f0-9]{4}-[a-f0-9]{4}-[a-f0-9]{12}$/i);
  return encodeURIComponent(value);
}

export function shoppingFixtures(api,mail) {
  for (const root of [api,mail]) assert.match(root,/^http:\/\/127\.0\.0\.1:\d{1,5}\/api\/v1\/$/);
  async function request(method,path,body,headers,expected) {
    const url=new URL(api);
    const [route,...query]=path.split('?');
    for (const part of route.split('/')) assert.match(part,/^[a-z0-9-]+$/i);
    url.pathname+=route;
    if (query.length) {
      assert.equal(query.length,1);
      assert.match(query[0],/^version=\d+$/);
      url.search=query[0];
    }
    const res=await fetch(url,{method,redirect:'error',headers:{'Content-Type':'application/json',...headers},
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
      if (found) code=(await(await fetch(mail+'message/'+encodeURIComponent(found.ID))).json()).Text.match(/\b\d{8}\b/)?.[0];
      if (!code) await pause(500);
    }
    assert.ok(code,'Bestätigungsmail fehlt.');
    await request('POST','email-verifications',{email,code});
    const {token}=await request('POST','session',{email,password},{'X-Client':'android'});
    const call=(method,path,body,key=false,status)=>request(method,path,body,{'X-Client':'android',
      Authorization:'Bearer '+token,...(key?{'Idempotency-Key':randomUUID()}:{})},status);
    return {email,password,call};
  }
  return {request,account};
}
