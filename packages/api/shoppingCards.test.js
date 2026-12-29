import test from 'node:test';
import assert from 'node:assert/strict';
import { shoppingCards, stepQuantity } from './shoppingCards.js';

const lisa = {id:'l', membershipId:'one', ownerName:'Lisa', recipient:'MEMBER', quantity:1};
const alex = {id:'a', membershipId:'two', ownerName:'Alex', recipient:'SELF', quantity:1};
const rows = [
  {id:'o', name:'Marktoliven', shares:[lisa, alex]},
  {id:'b', name:'Brot', shares:[{...lisa,id:'b1',membershipId:'three-id'}]},
  {id:'c', name:'Brot', shares:[{id:'c1',recipient:'ALL',quantity:1}]}
];

test('#95 · IDs trennen gleiche Namen, Treffer behalten alle Anteile', () => {
  const find = (query, filter) => shoppingCards(rows, [], query, filter);
  const {cards,filters} = find(' OLIV ', 'one');
  assert.equal(cards[0].open, 2);
  assert.equal(cards[0].shares.length, 2);
  assert.deepEqual(filters, [
    ['', 'Alle (3)'], ['one', 'Für Lisa · one'], ['two','Für Alex'], ['three-id','Für Lisa · three-'], ['ALL','Für alle']
  ]);
  assert.deepEqual(cards[0].shares,[{...lisa,open:1},{...alex,open:1}]);
  const legacy = [{...rows[0],shares:[{...lisa,membershipId:undefined}]}];
  assert.deepEqual(shoppingCards(legacy,[],'','').filters,[['','Alle (1)'],['ALL','Für alle']]);
  assert.deepEqual(find('', 'one').cards.map(c => c.id), ['o']);
  assert.deepEqual(find('', 'three-id').cards.map(c => c.id), ['b']);
  assert.deepEqual(find(' OLIV ', 'ALL').cards, []);
  assert.deepEqual(find('', 'ALL').cards.map(c => c.id), ['c']);
  assert.equal(find('Brot', '').cards.length, 2);
});

test('#95 · fremde und eigene Reservierungen einmal abziehen, nur eigene Haken anzeigen', () => {
  const trips = [{mine:false,items:[{itemId:'l',quantity:1}]}];
  const first = shoppingCards(rows,trips,'','').cards[0];
  assert.equal(first.checked,false);
  assert.equal(first.open,1);
  trips.push({mine:true,items:[{itemId:'a',quantity:0.9}]});
  const card = shoppingCards(rows,trips,'','').cards[0];
  assert.equal(card.checked,false);
  assert.deepEqual(shoppingCards(rows,trips,'','one').baskets.map(b=>b.quantity),[1,0.9]);
  trips[1].items[0].quantity=1;
  assert.equal(shoppingCards(rows,trips,'oliv','one').cards.length,0);
  assert.equal(card.open,0.1);
  assert.deepEqual(card.shares.map(row=>row.open),[0,0.1]);
  assert.equal(stepQuantity(card.open,-1),0);
  assert.equal(stepQuantity(1.001,1),2.001);
});
