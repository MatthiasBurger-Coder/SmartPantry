import { useRef, useState } from 'react';
import { AccessibilityInfo, Modal, Pressable, ScrollView, Text, TextInput, useWindowDimensions, View } from 'react-native';
import { Icon } from './Icon';
import { HouseholdBadge, HouseholdButton } from './HouseholdControls';
import { shoppingCards, stepQuantity } from '@smartpantry/api';
import { useShoppingCache } from './ShoppingCache';
import type { ShoppingCard, SharedItem, ShoppingPosition, ShoppingTrip } from '@smartpantry/api';
import type { CommunityModel } from './CommunityScreen';
import { Action, Entry, useCommunityColors } from './CommunityControls';

type Props = { model: CommunityModel; home: string; admin: boolean; positions: ShoppingPosition[]; refresh: () => void;
  trips?: ShoppingTrip[]; pick?: (row: ShoppingCard) => void; withdraw?: (row: SharedItem) => void;
  locked?: boolean; title?: string; add?: () => void };
type Editor = { kind: 'name' | 'quantity' | 'remove'; id: string; value: string; label?: string; context?: ShoppingPosition['editContext'] };
const amount = (quantity: number) => quantity.toLocaleString('de-DE', { maximumFractionDigits: 3 });
export function ShoppingPositions({ model, home, admin, positions, refresh, trips = [], pick, locked, withdraw, title, add }: Props) {
  const c = useCommunityColors();
  const {width,fontScale}=useWindowDimensions();
  const stackTitle=width<=320 || fontScale>1.2;
  const {cache,view}=useShoppingCache();
  const offline=view?.offline;
  const search=useRef<React.ComponentRef<typeof TextInput>>(null);
  const [query, setQuery] = useState('');
  const [filter, setFilter] = useState('');
  const [collapsed, setCollapsed] = useState<string[]>([]);
  const [editor, setEditor] = useState<Editor>();
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  async function save(editor: Editor) {
    if (!editor || busy) return;
    setBusy(true);
    setError('');
    try {
      if (editor.kind === 'remove') {
        await model.removeShoppingPosition(home,editor.id);
      } else if (editor.kind === 'name') {
        const name = editor.value.trim();
        if (!name || [...name].length > 120) throw new Error('Gib einen Namen mit höchstens 120 Zeichen ein.');
        if (offline && cache) await cache.field('NAME',editor.id,name);
        else await model.renameShoppingPosition(home, editor.id, name, editor.context);
      } else {
        const quantity = Number(editor.value.replace(',', '.'));
        if (!/^\d+(?:[.,]\d{1,3})?$/.test(editor.value) || quantity > 999999999.999)
          throw new Error('Gib eine Menge ab 0 mit höchstens drei Nachkommastellen ein.');
        if (offline && cache) await cache.field('OPEN_QUANTITY',editor.id,quantity);
        else await model.setOwnOpenQuantity(home, editor.id, quantity, editor.context);
      }
      setEditor(undefined);
      if (!offline) refresh();
    } catch (reason) { setError(reason instanceof Error ? reason.message : 'Speichern fehlgeschlagen.'); }
    finally { setBusy(false); }
  }
  const {cards, filters} = shoppingCards(positions, trips, query, filter);
  const text = { color:c.text };
  const line = { flexDirection:'row', flexWrap:'wrap', alignItems:'center', gap:6 } as const;
  const touch = { minHeight:48, minWidth:44, justifyContent:'center', alignItems:'center' } as const;
  const disabled = busy || !!locked;
  return <View style={{gap:10}}>
    <View style={stackTitle ? {gap:6} : {...line, justifyContent:'space-between'}}>
      <View style={stackTitle ? {width:'100%'} : {flexGrow:1,flexShrink:1,flexBasis:120}}>
        <Text accessibilityRole="header" style={{...text,fontWeight:'700',fontSize:21}}>{title}</Text>
        <Text accessibilityLiveRegion="polite" style={text}>Gemeinsame Einkaufsliste · {cards.length} Artikel</Text>
      </View>
      {add && <HouseholdButton label="Artikel hinzufügen" icon="plus" tone="primary" press={add} disabled={disabled} />}
    </View>
    <TextInput ref={search} value={query} onChangeText={setQuery} accessibilityLabel="Artikel suchen" placeholder="Artikel suchen …"
      placeholderTextColor={c.text} style={{...text,borderWidth:1,borderColor:c.border,borderRadius:10,padding:10,minHeight:48}} />
    <View style={line}>{filters.map(([id,label]) => <Pressable key={id} accessibilityRole="button"
      accessibilityLabel={label} accessibilityState={{selected:filter===id}} onPress={() => setFilter(id)}
      style={{...touch,borderRadius:24,borderColor:c.border,borderWidth:1,paddingHorizontal:8,maxWidth:'100%',
        backgroundColor:filter===id ? c.action : c.surface}}>
      <Text style={{color:filter===id ? c['on-action'] : c.text}}>{id && id !== 'ALL' ? label.slice(4) : label}</Text>
    </Pressable>)}</View>
    {!!error && <Text style={text} accessibilityLiveRegion="polite">{error}</Text>}
    {!positions.length ? <Text style={text}>Die gemeinsame Liste ist leer.</Text> :
      !cards.length && <Text style={text}>{query || filter ? 'Keine passenden Artikel.' : 'Alles liegt im Korb.'}</Text>}
    {cards.map(position => {
      const expanded = !collapsed.includes(position.id);
      const total = amount(position.open) + ' ' + position.unit;
      return <View key={position.id} style={{backgroundColor:c.surface,borderRadius:14,borderColor:c.border,borderWidth:1,padding:10,gap:6}}>
        <View style={line}>
          <Pressable accessibilityRole="checkbox" accessibilityLabel={position.name + ' · ' + total + ' in den Einkaufskorb legen'}
            accessibilityState={{checked:position.checked, disabled}} disabled={disabled} style={touch} onPress={() => {
              pick?.(position);
              if (search.current) AccessibilityInfo.sendAccessibilityEvent(search.current,'focus');
            }}>
            <Text style={{fontSize:24,color:c.action}}>{position.checked ? '☑' : '☐'}</Text>
          </Pressable>
          <Pressable accessibilityRole="button" accessibilityState={{expanded}}
            accessibilityLabel={position.name + ' · ' + total + ' · Anteile'}
            onPress={() => setCollapsed(expanded ? [...collapsed,position.id] : collapsed.filter(id => id !== position.id))}
            style={{...line,minHeight:48,flex:1}}>
            <Icon name="cart" color={c.action} />
            <Text style={{...text,fontWeight:'700',fontSize:17,flexShrink:1}}>{position.name}</Text>
            <HouseholdBadge label={total} />
            <Text style={text}>{expanded ? '⌃' : '⌄'}</Text>
          </Pressable>
        </View>
        {expanded && <>
          {position.shares.map(row => {
            const who = row.ownerName ?? 'alle';
            const label = position.name + ' für ' + who;
            const change = {kind:'quantity',id:row.id,value:String(row.open),context:position.editContext,
              label:row.recipient === 'SELF' ? 'Meine offene Menge' : 'Neue offene Menge'} as const;
            function step(delta: -1 | 1) {
              return <Pressable style={touch} accessibilityRole="button" disabled={disabled || (delta < 0 ? !row.open : row.open >= 999999999)}
                accessibilityLabel={label + (delta < 0 ? ' verringern' : ' erhöhen')}
                onPress={() => void save({...change,value:String(stepQuantity(row.open,delta))})}>
                <Text style={{color:c.action,fontSize:21}}>{delta < 0 ? '−' : '+'}</Text>
              </Pressable>;
            }
            return <View key={row.id} style={{gap:3}}>
              <View style={line}>
                <View style={{backgroundColor:c['success-bg'],padding:7,borderRadius:22}}>
                  {row.ownerName ? <Text style={{color:c['success-text']}}>{Array.from(row.ownerName)[0]}</Text> : <Icon name="people" color={c.action} />}
                </View>
                <View accessible accessibilityLabel={label + ' · ' + amount(row.open) + ' ' + row.unit + ' offen'}
                  style={{flexGrow:1,flexShrink:1}}>
                  <Text style={{...text,fontWeight:'600'}}>Für {who}</Text>
                  <Text style={text}>Offene Menge: {amount(row.open)} {row.unit}</Text>
                </View>
                {(admin || row.recipient !== 'MEMBER') && <View style={{...line,borderWidth:1,borderRadius:10,borderColor:c.border}}>
                  {step(-1)}
                  <Pressable accessibilityRole="button" accessibilityLabel={label + ' · offene Menge ändern'}
                    style={touch} disabled={disabled} onPress={() => setEditor(change)}>
                    <Text style={text}>{amount(row.open)}</Text>
                  </Pressable>
                  {step(1)}
                </View>}
              </View>
              {withdraw && !offline && row.recipient === 'SELF' && row.open > 0 && <View style={{alignSelf:'flex-end'}}>
                <HouseholdButton label={'Auf private Liste · ' + label} shortLabel="Auf private Liste" icon="list"
                  disabled={disabled} press={() => withdraw?.(row)} />
              </View>}
            </View>;
          })}
          <View style={{...line,borderTopWidth:1,borderColor:c.border,paddingTop:6,justifyContent:'space-between'}}>
            <HouseholdButton icon="pencil" label={'Bezeichnung ändern · ' + position.name} shortLabel="Bezeichnung ändern"
              disabled={disabled} press={() => setEditor({kind:'name',id:position.id,value:position.name,context:position.editContext})} />
            {!offline && (admin || position.shares.every(row => row.recipient !== 'MEMBER')) &&
              <HouseholdButton icon="trash" label={'Entfernen · ' + position.name} shortLabel="Entfernen"
                disabled={disabled} press={() => setEditor({kind:'remove',id:position.id,value:position.name})} />}
          </View>
        </>}
      </View>;
    })}
    {editor && <Modal onRequestClose={() => { if (!busy) setEditor(undefined); }}>
      <ScrollView keyboardShouldPersistTaps="handled" style={{backgroundColor:c.surface}} contentContainerStyle={{padding:24,gap:10}}>
        {!!error && <Text accessibilityRole="alert" style={text}>{error}</Text>}
        {editor.kind === 'remove' ? <Text style={text}>{editor.value} · Alle offenen Mengen entfernen? Abgehakte Mengen bleiben im Einkauf.</Text> :
          <Entry autoFocus label={editor.label ?? 'Gemeinsame Bezeichnung'} value={editor.value}
            decimal={editor.kind === 'quantity'} change={value => setEditor({...editor, value})} disabled={busy} />}
        {editor.kind === 'quantity' && <Text style={text}>Mit 0 entfällt der offene Bedarf. Abgehakte Mengen bleiben im Einkauf.</Text>}
        <Action label={editor.kind === 'remove' ? 'Entfernen bestätigen' : 'Änderung speichern'} press={() => void save(editor)} disabled={busy} />
        <Action label="Änderung verwerfen" press={() => setEditor(undefined)} disabled={busy} />
      </ScrollView>
    </Modal>}
  </View>;
}
