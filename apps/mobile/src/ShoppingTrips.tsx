import { type ReactNode, useEffect, useRef, useState } from 'react';
import { Modal, ScrollView, Text, View, useColorScheme } from 'react-native';
import { correctCard, shoppingCards, takeCard, type Basket, type CardInput, type ShoppingCard,
  type ShoppingPosition, type ShoppingTrip } from '@smartpantry/api';
import type { CommunityModel } from './CommunityScreen';
import { Action, Entry, useCommunityColors } from './CommunityControls';
import { useShoppingCache } from './ShoppingCache';
import { HouseholdBadge } from './HouseholdControls';

type Props = {
  initialTrips?: ShoppingTrip[];
  positions: ShoppingPosition[];
  children: (trips:ShoppingTrip[], pick:(card:ShoppingCard)=>void, locked:boolean) => ReactNode;
  model: CommunityModel; home: string; refreshItems: () => Promise<void>;
};
type Draft = {trip:ShoppingTrip; basket?:Basket; clear?:boolean; values:Record<string,string>};
const amount = (quantity:number) => quantity.toLocaleString('de-DE',{maximumFractionDigits:3});

export function ShoppingTrips({model,home,positions,refreshItems,initialTrips=[],children}:Props) {
  const c=useCommunityColors();
  const dark=useColorScheme()==='dark';
  const {cache,view}=useShoppingCache();
  const cart=view?.home===home ? view : null;
  const trips=cart?.trips ?? initialTrips;
  const mine=trips.find(t=>t.mine && t.items.length);
  const {baskets}=shoppingCards(cart?.positions ?? positions,trips,'','');
  const [draft,setDraft]=useState<Draft>();
  const [busy,setBusy]=useState(false);
  const [message,setMessage]=useState('');
  const sending=useRef(false);
  const count=(cart?.pendingCards ?? 0)+(cart?.changes.length ?? 0)+(cart?.fields.length ?? 0);
  const blocked=busy || !!cart?.offline || !!count;
  const text={color:c.text};
  useEffect(()=>{
    if (!cache) return;
    let active=true;
    let timer:ReturnType<typeof setTimeout>;
    async function check() {
      try { await cache?.checkRevision(home); }
      catch { if (active) setMessage('Abgleich nicht möglich.'); }
      if (active) timer=setTimeout(check,850);
    }
    timer=setTimeout(check,850);
    return ()=>{active=false;clearTimeout(timer);};
  },[cache,home]);
  function begin(trip:ShoppingTrip,basket?:Basket,clear=false) {
    setMessage('');
    setDraft({trip,basket,clear,values:Object.fromEntries((basket?.lines ?? trip.items).map(row=>[row.itemId,String(row.quantity)]))});
  }
  async function run(work:()=>Promise<unknown>,refresh=false) {
    if (sending.current) return;
    sending.current=true;
    setBusy(true);
    setMessage('');
    try {
      await work();
      if (refresh) await refreshItems();
      if (refresh && draft && !draft.basket) setMessage(draft.clear?'Korb geleert.':'Dein Einkauf ist abgeschlossen.');
      setDraft(undefined);
    } catch (error) {
      setMessage(error instanceof Error ? error.message : 'Speichern fehlgeschlagen.');
      if ([403,404,409].includes((error as {status:number}).status)) {
        setDraft(undefined);
        await refreshItems().catch(()=>setMessage('Abgleich nicht möglich.'));
      }
    } finally {sending.current=false;setBusy(false);}
  }
  async function apply(input:CardInput) {
    if (cache) return cache.card(input);
    const state=await model.getShoppingSyncState(home);
    await model.applyShoppingCard(home,{...input,membershipId:state.membershipId,eventId:globalThis.crypto.randomUUID()});
    await refreshItems();
  }
  async function submit(d:Draft) {
    if (d.clear) return model.discardTrip(home,d.trip.id,d.trip.version);
    const lines=(d.basket?.lines ?? d.trip.items).map(row=>{
      const raw=d.values[row.itemId];
      const quantity=Number(raw.replace(',','.'));
      if (!/^\d+(?:[.,]\d{1,3})?$/.test(raw) || quantity>row.quantity)
        throw new Error('Gib für '+row.name+' eine Menge von 0 bis '+amount(row.quantity)+' '+row.unit+' ein.');
      return {itemId:row.itemId,quantity};
    });
    if (d.basket) return apply(correctCard(d.basket,lines));
    const selected=lines.filter(line=>line.quantity>0);
    if (!selected.length) throw new Error('Gib mindestens eine gekaufte Menge ein.');
    return model.completeTrip(home,d.trip.id,d.trip.version,selected);
  }
  if (view?.revoked) return null;
  return <View style={{gap:10}}>
    {!draft && !!message && <Text accessibilityRole="alert" style={text}>{message}</Text>}
    {cart?.offline && <Action label="Erneut versuchen" disabled={busy} press={()=>void run(refreshItems)} />}
    {count>0 && <Text accessibilityLiveRegion="polite" style={{color:dark?'#FFBC8A':'#8A3500'}}>Ausstehende Änderungen: {count}</Text>}
    {!!cart?.notice && <Text accessibilityLiveRegion="polite" style={cart.notice.startsWith('Abgleich abgeschlossen.') ?
      {color:c['success-text'],backgroundColor:c['success-bg']} : text}>{cart.notice}</Text>}
    {cart?.conflicts.map(name=><Text key={name} accessibilityRole="alert" style={text}>
      {name} · Konflikt bei Menge oder Aufteilung. Prüfe den aktuellen Stand und hake bei Bedarf erneut ab.
    </Text>)}
    {cart?.changes.filter(row=>row.conflict).map(row=><Action key={row.itemId}
      label={'Konflikt · Lokale Änderung verwerfen · '+(cart.items.find(item=>item.id===row.itemId)?.name ?? 'Artikel')}
      press={()=>void run(()=>cache!.discardConflict(row.itemId))} />)}
    {children(trips,card=>void run(()=>apply(takeCard(card))),busy || !!draft)}
    {!!baskets.length && <Text accessibilityRole="header" style={{...text,fontWeight:'700',fontSize:21}}>Einkaufskorb</Text>}
    {baskets.map(b=><View key={b.trip.id+b.position.id} style={{backgroundColor:c['success-bg'],borderRadius:14,
      borderColor:c['success-text'],borderWidth:2,padding:10,gap:6}}>
      <Text accessibilityRole="header" style={{color:c['success-text'],fontWeight:'700',fontSize:17}}>✓ {b.position.name} · Im Korb von {b.trip.shopperName}</Text>
      <HouseholdBadge label={amount(b.quantity)+' '+b.position.unit} />
      {b.lines.map(row=><Text key={row.itemId} style={{color:c['success-text']}}>
        Für {row.ownerName ?? 'alle'} · {amount(row.quantity)} {row.unit}
      </Text>)}
      {b.trip.mine && <View style={{backgroundColor:c.surface,borderRadius:10,paddingHorizontal:10}}>
        <Action label={'Menge korrigieren · '+b.position.name} press={()=>begin(b.trip,b)} disabled={busy} />
        <Action label={'Entfernen aus dem Korb · '+b.position.name} press={()=>void run(()=>apply(correctCard(b)))} disabled={busy} />
      </View>}
    </View>)}
    {mine && <>
      <Action label="Einkauf abschließen" disabled={blocked} press={()=>begin(mine)} />
      <Action label="Korb leeren" disabled={blocked} press={()=>begin(mine,undefined,true)} />
    </>}
    {draft && <Modal onRequestClose={()=>{if (!busy) setDraft(undefined);}}>
      <ScrollView keyboardShouldPersistTaps="handled" style={{backgroundColor:c.surface}} contentContainerStyle={{padding:24,gap:10}}>
        <Text accessibilityRole="header" style={text}>{draft.clear?'Alle eigenen Haken freigeben?':'Welche Mengen behältst du? Der Rest bleibt offen.'}</Text>
        {!!message && <Text accessibilityRole="alert" style={text}>{message}</Text>}
        {!draft.clear && (draft.basket?.lines ?? draft.trip.items).map(row=><Entry key={row.itemId}
          label={row.name+' für '+(row.ownerName ?? 'alle')+' ('+row.unit+')'} decimal disabled={busy}
          value={draft.values[row.itemId]} change={value=>setDraft({...draft,values:{...draft.values,[row.itemId]:value}})} />)}
        <Action label={draft.clear?'Leeren bestätigen':draft.basket?'Menge speichern':'Fertig'} disabled={draft.basket?busy:blocked}
          press={()=>void run(()=>submit(draft),!draft.basket)} />
        <Action label="Abbrechen" disabled={busy} press={()=>setDraft(undefined)} />
      </ScrollView>
    </Modal>}
  </View>;
}
