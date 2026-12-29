import test from 'node:test';
import assert from 'node:assert/strict';
import {randomUUID} from 'node:crypto';
import {fixtureId,shoppingFixtures} from './shopping-fixtures.mjs';

test('Nur vollständige UUIDs werden als Pfadsegment übernommen',()=>{
  const id=randomUUID();
  assert.equal(fixtureId(id),id);
  for (const bad of [null,'..',id+'/items',id+'?version=3',id+'#x','%2e%2e']) {
    assert.throws(()=>fixtureId(bad));
  }
});

test('API und Mailpit bleiben auf den lokalen Testports',()=>{
  const root='http://127.0.0.1:28081/api/v1/';
  assert.ok(shoppingFixtures(root,root).request);
  assert.throws(()=>shoppingFixtures('https://example.invalid/',root));
  assert.throws(()=>shoppingFixtures(root,root+'other/'));
});

test('Die Zieladresse steht vor der Pfadauswahl fest',async t=>{
  const root='http://127.0.0.1:28081/api/v1/';
  const {request}=shoppingFixtures(root,root);
  const mock=t.mock.method(globalThis,'fetch',async()=>new Response(null,{status:204}));
  for (const path of ['//example.invalid','../other','items?version=1&x=3','items?version=1?x']) {
    await assert.rejects(request('GET',path));
  }
  assert.equal(mock.mock.callCount(),0);
  await request('DELETE','shopping-trips/abc?version=2');
  const [url,options]=mock.mock.calls[0].arguments;
  assert.equal(url.href,root+'shopping-trips/abc?version=2');
  assert.equal(options.redirect,'error');
});
