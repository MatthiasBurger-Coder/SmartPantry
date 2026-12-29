import assert from 'node:assert/strict';
import {randomUUID} from 'node:crypto';
import {shoppingCards,takeCard,correctCard} from '../packages/api/shoppingCards.js';
import {fixtureId,shoppingFixtures} from './shopping-fixtures.mjs';

const [apiPort,mailPort]=process.argv.slice(2);
for (const port of [apiPort,mailPort]) assert.match(port,/^\d{4,5}$/);
const {request,account}=shoppingFixtures('http://127.0.0.1:'+apiPort+'/api/v1/','http://127.0.0.1:'+mailPort+'/api/v1/');
const {version}=await request('GET','terms');
const alex=await account('Alex',version), lisa=await account('Lisa',version);
const home=await alex.call('POST','me/household',{name:'Testmarkt'},true);
const invite=await alex.call('POST','me/household/invitations',{email:lisa.email},true);
await lisa.call('POST','invitations/accept',{token:invite.linkPath.split('#')[1]});
const base='households/'+fixtureId(home.id)+'/shopping-list/',trips='households/'+fixtureId(home.id)+'/shopping-trips';
const milk=await alex.call('POST',base+'items',{name:'Milch',unit:'l',quantity:1,recipient:'SELF'},true);
const positionId=(await alex.call('GET',base+'positions'))[0].id;
const milk2=await lisa.call('POST',base+'items',{name:'Milch',unit:'l',quantity:2,recipient:'SELF',placement:'COMBINE',positionId},true);
const all=await alex.call('POST',base+'items',{name:'Milch',unit:'l',quantity:1,recipient:'ALL',placement:'COMBINE',positionId},true);
const ids=[milk.id,milk2.id,all.id];
const lines=values=>ids.map((itemId,i)=>({itemId,quantity:values[i]}));
const none=[0,0,0], full=[1,2,1], rest=[0,1,0], kept=[1,1,1];
const {membershipId}=await alex.call('GET',base+'sync');
const action=input=>({...input,membershipId,eventId:randomUUID()});
const apply=input=>alex.call('POST',trips+'/cards',input);
async function check(open,held,done=none) {
  const snapshot=await alex.call('GET',base+'sync');
  const view=shoppingCards(snapshot.positions,snapshot.trips,'','');
  for(const [i,id] of ids.entries()) {
    const free=view.cards[0]?.shares.find(r=>r.id===id)?.open ?? 0;
    const reserved=view.baskets.flatMap(b=>b.lines).filter(r=>r.itemId===id).reduce((sum,r)=>sum+r.quantity,0);
    assert.deepEqual([free,reserved,free+reserved+done[i]],[open[i],held[i],full[i]]);
  }
  return view;
}
const take=async()=>apply(action(takeCard((await check(full,none)).cards[0])));
await take();
const basket=(await check(none,full)).baskets[0];
await apply(action(correctCard(basket,lines(kept))));
const partial=await check(rest,kept);
await alex.call('DELETE',trips+'/'+fixtureId(basket.trip.id)+'?version='+Number(basket.trip.version),undefined,false,409);
await check(rest,kept);
await apply(action(takeCard(partial.cards[0])));
const release=action(correctCard((await check(none,full)).baskets[0]));
await apply(release);
await check(full,none);
await take();
await apply(release);
const {trip}=(await check(none,full)).baskets[0];
const archive=await alex.call('POST',trips+'/'+fixtureId(trip.id)+'/complete',{version:trip.version,items:lines(kept)});
const done=ids.map(id=>archive.items.find(row=>row.itemId===id).quantity);
assert.deepEqual(done,kept);
await check(rest,none,done);
console.log('Vier Liter je Anteil geprüft, einschließlich veraltetem Leeren, wiederholter Rückgabe und Abschluss mit drei Litern.');
