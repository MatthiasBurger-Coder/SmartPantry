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
