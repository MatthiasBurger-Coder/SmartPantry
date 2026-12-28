import { useState, useSyncExternalStore } from 'react';
import { ScrollView, Text, View, useColorScheme } from 'react-native';
import type { OfflineShopping } from './OfflineShopping';
import { Action, Entry, useCommunityColors } from './CommunityControls';

const qty = (n: number) => n.toLocaleString('de-DE', {maximumFractionDigits: 3});
export function ShoppingSyncNotice({cache}: {cache: OfflineShopping}) {
  const view = useSyncExternalStore(cache.subscribe, cache.snapshot);
  const dark = useColorScheme() === 'dark';
  const [feedback, setFeedback] = useState('');
  return <View style={{gap: 5}}>
    {view.rejected.map(event => <View key={event.eventId}><Text accessibilityLiveRegion="polite" style={{color: dark ? '#9BCDFF' : '#004C87'}}>
      {'Konflikt · Der Serverstand wurde übernommen. Verworfener Wert: ' + event.value + '. Du kannst den Wert erneut bearbeiten.'}
    </Text><Action label={'Erneut anwenden · ' + event.value} press={() => {
      setFeedback('');
      void cache.field(event.field,event.targetId,event.value).catch(error => setFeedback(error.message));
    }} /></View>)}
    {!!feedback && <Text accessibilityRole="alert" style={{color: dark ? '#9BCDFF' : '#004C87'}}>{feedback}</Text>}
  </View>;
}
type Editor = {kind: 'NAME' | 'OPEN_QUANTITY' | 'CART'; target: string; label: string; value: string; max?: number};
export function OfflineListScreen({cache, close, logout, reconnect}: {
  cache: OfflineShopping; close?: () => void; logout?: () => void; reconnect?: () => void
}) {
  const view = useSyncExternalStore(cache.subscribe, cache.snapshot);
  const colors = useCommunityColors();
  const dark = useColorScheme() === 'dark';
  const [editor, edit] = useState<Editor>();
  const [message, tell] = useState('');
  const [busy, lock] = useState(false);
  const mine = view.trips.find(t => t.mine);
  const count = view.changes.length + view.fields.length;
  const orange = {color: dark ? '#FFBC8A' : '#8A3500'};
  const text = {color: colors.text};
  function held(item: string, own?: boolean) {
    return view.trips.filter(t => own === undefined || t.mine === own).flatMap(t => t.items)
      .filter(i => i.itemId === item).reduce((sum,i) => sum + Math.round(1000 * i.quantity), 0);
  }
  async function save() {
    if (!editor || busy) return;
    lock(true); tell('');
    try {
      if (editor.kind === 'NAME') await cache.field('NAME', editor.target, editor.value.trim());
      else {
        const n = Number(editor.value.replace(',', '.'));
        if (!/^\d+(?:[.,]\d{1,3})?$/.test(editor.value) || n > (editor.max ?? 999999999.999))
          throw new Error('Bitte gib eine verfügbare Menge mit höchstens drei Nachkommastellen ein.');
        if (editor.kind === 'OPEN_QUANTITY') await cache.field('OPEN_QUANTITY', editor.target, n);
        else if (mine) await cache.change(view.home, mine, editor.target, n);
      }
      edit(undefined);
    } catch (error) { tell(error instanceof Error ? error.message : 'Änderung konnte nicht gespeichert werden.'); }
    finally { lock(false); }
  }
  return <ScrollView keyboardShouldPersistTaps="handled" contentContainerStyle={{padding:20,gap:10}}>
    <Text accessibilityRole="header" style={{...text,fontSize:24}}>Gemeinschaftsliste</Text>
    {!!view.name && <Text style={text}>{view.name}</Text>}
    {view.offline && <Text accessibilityLiveRegion="polite" style={text}>Offline · Letzte synchronisierte Liste</Text>}
    {!!view.notice && <Text accessibilityLiveRegion="polite" style={view.notice.startsWith('Abgleich abgeschlossen.') ?
      {color:colors['success-text'],backgroundColor:colors['success-bg']} : text}>{view.notice}</Text>}
    {count > 0 && <Text accessibilityLiveRegion="polite" style={orange}>{'Ausstehende Änderungen: ' + count}</Text>}
    <ShoppingSyncNotice cache={cache} />
    {!view.positions.length && !view.revoked && !!view.home && <Text style={text}>Die Gemeinschaftsliste ist leer.</Text>}
    {view.positions.map(position => <View key={position.id} style={{gap:4}}>
      <Text accessibilityRole="header" style={text}>{position.name + ' · ' + qty(position.quantity) + ' ' + position.unit}</Text>
      {position.shares.length > 1 && <Text style={text}>{position.name + ' · gemeinsam noch offen: ' +
        qty(position.shares.reduce((n,r) => n + Math.max(0, Math.round(1000*r.quantity) - held(r.id)),0)/1000) + ' ' + position.unit}</Text>}
      {view.fields.some(f => f.field === 'NAME' && f.targetId === position.id) && <Text style={orange}>Ausstehend · Bezeichnung</Text>}
      <Action label={'Bezeichnung ändern · ' + position.name} disabled={busy}
        press={() => edit({kind:'NAME',target:position.id,label:'Gemeinsame Bezeichnung',value:position.name})} />
      {position.shares.map(row => {
        const label = position.name + ' für ' + (row.ownerName ?? 'alle');
        const maximum = Math.max(0, Math.round(1000 * row.quantity) - held(row.id,false)) / 1000;
        const own = held(row.id,true) / 1000;
        const open = Math.max(0, Math.round(1000 * maximum) - Math.round(1000 * own)) / 1000;
        return <View key={row.id}><Text style={text}>{label + ' · offen: ' + qty(open) + ' ' + row.unit + ' · im eigenen Korb: ' + qty(own)}</Text>
          {(view.changes.some(c => c.itemId === row.id) || view.fields.some(f => f.targetId === row.id)) &&
            <Text style={orange}>Ausstehend · Menge</Text>}
          {mine && <Action label={'Haken ändern · ' + label} disabled={busy} press={() =>
            edit({kind:'CART',target:row.id,label:'Menge im Korb',value:String(own || Math.min(1,maximum)),max:maximum})} />}
          {(view.admin || row.recipient !== 'MEMBER') && <Action label={'Offene Menge ändern · ' + label} disabled={busy}
            press={() => edit({kind:'OPEN_QUANTITY',target:row.id,label:'Offene Menge',value:String(open)})} />}
        </View>;
      })}
      {editor && (editor.target === position.id || position.shares.some(r=>r.id===editor.target)) && <>
        <Entry label={editor.label} value={editor.value} change={value => edit({...editor,value})} disabled={busy} decimal={editor.kind !== 'NAME'} />
        <Action label="Änderung speichern" press={() => void save()} disabled={busy} />
        <Action label="Abbrechen" press={() => edit(undefined)} disabled={busy} />
      </>}
    </View>)}
    {!!message && <Text accessibilityRole="alert" style={text}>{message}</Text>}
    {reconnect && <Action label="Verbindung prüfen" press={reconnect} />}
    {close && <Action label="Zur Übersicht" press={close} />}
    {logout && <Action label="Abmelden" press={logout} />}
  </ScrollView>;
}
