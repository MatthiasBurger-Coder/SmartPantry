import { type ComponentRef, type Ref, useEffect, useRef, useState } from 'react';
import { BackHandler, Modal, Pressable, ScrollView, Text, TextInput, useColorScheme, View } from 'react-native';
import type { createAccount, Household, HouseholdDetails, Placement, PrivateItem, ShoppingTrip, ShoppingPosition } from '@smartpantry/api';
import { HouseholdManagement } from './HouseholdManagement';
import { Icon } from './Icon';
import { HouseholdBadge, HouseholdButton } from './HouseholdControls';
import { ShoppingTrips } from './ShoppingTrips';
import { OfflineListScreen, ShoppingSyncNotice } from './OfflineListScreen';
import { ShoppingPositions } from './ShoppingPositions';
import { useShoppingCache } from './ShoppingCache';
import { isConnectionUnconfirmed } from './OfflineShopping';
import tokens from '@smartpantry/design-system/native';

export type CommunityModel = ReturnType<typeof createAccount>;
type Props = {
  model: CommunityModel; household: boolean; initialShared?: boolean; openSharedList?: () => void;
  openNotifications?: () => void; profileInitials?: string; openProfile?: () => void; onBack?: () => void;
  close: () => void; headingRef: Ref<ComponentRef<typeof Text>>;
};
const emptyDraft = { name: '', quantity: '1', unit: 'Stück', privateNote: '' };

export function CommunityScreen({ model, household, initialShared = false, openSharedList,
  profileInitials, openProfile, openNotifications, close, onBack = close, headingRef }: Props) {
  const c = tokens[useColorScheme() === 'dark' ? 'dark' : 'light'];
  const { cache, view: cart } = useShoppingCache();
  const [home, setHome] = useState<Household | null>(null);
  const [items, setItems] = useState<PrivateItem[]>([]);
  const [shared, setShared] = useState(initialShared);
  const [adding, setAdding] = useState(false);
  const [initialTrips, setInitialTrips] = useState<ShoppingTrip[]>([]);
  const [forAll, setForAll] = useState(false);
  const [recipients, setRecipients] = useState<HouseholdDetails['members']>();
  const [assigned, setAssigned] = useState<HouseholdDetails['members'][number]>();
  const [transfer, setTransfer] = useState<{ id: string; name: string; unit: string; householdId?: string }>();
  const [positions, setPositions] = useState<ShoppingPosition[]>();
  const [matches, setMatches] = useState<ShoppingPosition[]>();
  const [placement, setPlacement] = useState<Placement>();
  const withdrawal = useRef<ReturnType<CommunityModel['withdrawal']> | undefined>(undefined);
  const [name, setName] = useState('');
  const [draft, setDraft] = useState(emptyDraft);
  const [phase, setPhase] = useState<'loading' | 'ready' | 'saving' | 'unavailable'>('loading');
  const [message, setMessage] = useState('');
  const [reload, setReload] = useState(0);
  const mounted = useRef(false);
  const saving = useRef(false);
  const createHousehold = useRef<ReturnType<CommunityModel['householdCreation']> | null>(null);
  const createItem = useRef<ReturnType<CommunityModel['privateItemCreation']> | null>(null);
  const createShared = useRef<ReturnType<CommunityModel['sharedItemCreation']> | null>(null);

  useEffect(() => {
    const subscription = BackHandler.addEventListener('hardwareBackPress', () => {
      if (!saving.current) onBack();
      return true;
    });
    return () => subscription.remove();
  }, [onBack]);

  useEffect(() => {
    let active = true;
    mounted.current = true;
    async function load() {
      try {
        if (household || shared) {
          const value = await model.getHousehold();
          if (active) setHome(value);
          if (value && cache?.snapshot().revoked) await cache.open(value.id);
          if (shared) {
            if (value && cache) {
              await cache.open(value.id);
              if (active) setPositions(cache.snapshot().positions);
            } else if (value) {
              const [rows,trips]=await Promise.all([model.getShoppingPositions(value.id),model.getShoppingTrips(value.id)]);
              if (active) {setPositions(rows); setInitialTrips(trips);}
            }
          }
        } else {
          const values = await model.getPrivateItems();
          if (active) setItems(values);
        }
        if (active) setPhase('ready');
      } catch (reason) {
        if (cache && !household && isConnectionUnconfirmed(reason)) await cache.open().catch(() => {});
        if (cache && shared && (reason as {status?: number})?.status === 403) await cache.clear(true).catch(() => {});
        if (active) setPhase('unavailable');
      }
    }
    void load();
    return () => { active = false; mounted.current = false; };
  }, [model, household, shared, reload, cache]);

  function refresh() {
    if (!shared || !positions) {
      setPositions(undefined);
      setPhase('loading');
    } else setPhase('ready');
    setReload(value => value + 1);
  }

  async function duplicateOptions(error: unknown, homeId: string, name: string, unit: string) {
    if (!['MATCH_FOUND', 'POSITION_CHANGED'].includes((error as {code?:string})?.code ?? '')) return false;
    const all = await model.getShoppingPositions(homeId);
    if (mounted.current) {
      setMatches(all.filter(row => row.name.trim().toLowerCase() === name.trim().toLowerCase() && row.unit === unit.trim()));
      setPlacement(undefined);
      setMessage('Diesen Artikel gibt es bereits. Wie möchtest du ihn hinzufügen?');
    }
    return true;
  }
  async function save() {
    if (saving.current || phase !== 'ready') return;
    const quantity = Number(draft.quantity.replace(',', '.'));
    if (household && (!name.trim() || [...name.trim()].length > 120 || /[\u0000-\u001f\u007f-\u009f]/.test(name))) {
      setMessage('Gib einen Haushaltsnamen mit höchstens 120 Zeichen ein.');
      return;
    }
    if (!household && (!draft.name.trim() || !draft.unit.trim() || !/^\d+(?:[.,]\d{1,3})?$/.test(draft.quantity)
        || quantity <= 0 || quantity > 999999999.999 || [...draft.name.trim()].length > 120
        || [...draft.unit.trim()].length > 32 || [...draft.privateNote.trim()].length > 1000)) {
      setMessage('Prüfe Artikel, Einheit und die positive Menge mit höchstens drei Nachkommastellen.');
      return;
    }
    saving.current = true;
    setPhase('saving');
    setMessage('');
    try {
      if (household) {
        createHousehold.current ??= model.householdCreation(name.trim());
        const value = await createHousehold.current();
        if (mounted.current) setHome(value);
      } else if (shared && home) {
        createShared.current ??= model.sharedItemCreation(home.id, {
          name: draft.name.trim(), quantity, unit: draft.unit.trim(), ...placement,
          ...(assigned ? {recipient:'MEMBER', membershipId:assigned.id} : {recipient:forAll ? 'ALL' : 'SELF'})
        });
        await createShared.current();
        if (mounted.current) {
          setAdding(false);
          setDraft(emptyDraft);
          setForAll(false);
          setAssigned(undefined);
          setRecipients(undefined);
          setMatches(undefined);
          setPlacement(undefined);
          createShared.current = null;
          setMessage('Artikel gespeichert.');
          refresh();
          return;
        }
      } else {
        createItem.current ??= model.privateItemCreation({
          name: draft.name.trim(), quantity, unit: draft.unit.trim(), privateNote: draft.privateNote.trim() || null
        });
        const value = await createItem.current();
        if (mounted.current) {
          setItems(previous => [...previous.filter(item => item.id !== value.id), value]);
          setDraft(emptyDraft);
          createItem.current = null;
        }
      }
      if (mounted.current) {
        setMessage(household ? 'Haushalt gegründet.' : 'Artikel gespeichert.');
        setPhase('ready');
      }
    } catch (reason) {
      if (mounted.current) {
        if (shared && home && await duplicateOptions(reason, home.id, draft.name, draft.unit).catch(() => false)) {
          createShared.current = null;
          setPhase('ready');
          return;
        }
        setMessage('Speichern wurde nicht bestätigt. Prüfe den neu geladenen Stand.');
        refresh();
      }
    } finally { saving.current = false; }
  }

  const text = { color: c.text, fontSize: 16 };
  const button = (label: string, action: () => void, disabled = false) =>
    <Pressable accessibilityRole="button" disabled={disabled} accessibilityState={{ disabled }}
      onPress={action} style={{ minHeight: 48, justifyContent: 'center', opacity: disabled ? 0.6 : 1 }}>
      <Text style={{ color: c.action, fontSize: 16, fontWeight: '700' }}>{label}</Text>
    </Pressable>;
  function field(label: string, value: string, update: (value: string) => void, decimal = false) {
    return <View style={{ gap: 4 }}><Text style={text}>{label}</Text>
      <TextInput accessibilityLabel={label} value={value} editable={phase === 'ready'}
        keyboardType={decimal ? 'decimal-pad' : 'default'} onChangeText={update}
        style={{ ...text, minHeight: 48, padding: 10, borderWidth: 1, borderColor: c.border, borderRadius: 8 }} />
    </View>;
  }
  function edit(key: keyof typeof draft, value: string) {
    createItem.current = null;
    createShared.current = null;
    setMatches(undefined);
    setPlacement(undefined);
    setDraft(previous => ({ ...previous, [key]: value }));
    setMessage('');
  }
  const hidden = !!(cart?.revoked && (shared || household) && home);
  async function selectMember() {
    try {
      const details = await model.getHouseholdMembers();
      if (mounted.current && details.id === home?.id) setRecipients(details.members.filter(member => member.id !== details.membershipId));
    } catch { if (mounted.current) setMessage('Die Haushaltsmitglieder konnten nicht geladen werden.'); }
  }
  const ready = !hidden && (phase === 'ready' || phase === 'saving');
  function switchList() {
    setAdding(false);
    setShared(!shared);
    setPhase('loading');
    setDraft(emptyDraft);
    setTransfer(undefined);
    withdrawal.current = undefined;
    setMatches(undefined);
    setPlacement(undefined);
    setPositions(undefined);
    setMessage('');
    setForAll(false);
    setAssigned(undefined);
    setRecipients(undefined);
    createItem.current = null;
    createShared.current = null;
  }
  async function move() {
    if (!transfer || saving.current) return;
    saving.current = true;
    setPhase('saving');
    setMessage('');
    let targetHome: string | undefined;
    try {
      if (transfer.householdId) {
        withdrawal.current ??= model.withdrawal(transfer.householdId, transfer.id);
        await withdrawal.current();
      }
      else {
        const target = await model.getHousehold();
        if (!target) throw new Error('Dafür brauchst du einen Haushalt.');
        targetHome = target.id;
        await model.shareItem(target.id, transfer.id, placement);
      }
      if (mounted.current) {
        setMessage(transfer.householdId ? 'Dein offener Anteil ist wieder privat.' : 'Der Artikel ist jetzt im Haushalt sichtbar.');
        cancelChoice();
        refresh();
      }
    } catch (error) {
      if (targetHome && await duplicateOptions(error, targetHome, transfer.name, transfer.unit).catch(() => false)) return;
      if (mounted.current) setMessage(error instanceof Error ? error.message : 'Bitte den aktuellen Stand prüfen.');
    } finally {
      saving.current = false;
      if (mounted.current) setPhase(current => current === 'saving' ? 'ready' : current);
    }
  }
  function cancelChoice() {
    setMatches(undefined);
    setPlacement(undefined);
    setTransfer(undefined);
    withdrawal.current = undefined;
    createShared.current = null;
  }
  function choosePlacement(value: Placement) {
    createShared.current = null;
    setPlacement(value);
  }
  function chooseTransfer(next: NonNullable<typeof transfer>) {
    cancelChoice();
    setTransfer(next);
    setMessage('');
  }
  if (shared && !household && cart?.revoked) return <View style={{padding:20}}>
    <Text style={{color:c.text}}>{cart.notice}</Text><HouseholdButton label="Zur Übersicht" icon="list" press={close} />
  </View>;
  if (shared && !household && !positions && cache && cart?.offline && cart.home)
    return <OfflineListScreen cache={cache} close={close} />;
  const fields = <>
      {matches && <View>
        {matches.map((row, index) => <View key={row.id}>{button((placement?.placement === 'COMBINE' && placement.positionId === row.id ? 'Gewählt: ' : '') +
          'Zusammenfassen mit ' + row.name + ' · ' + row.quantity + ' ' + row.unit + ' (Position ' + (index + 1) + ')',
          () => choosePlacement({ placement: 'COMBINE', positionId: row.id }), phase === 'saving')}</View>)}
        {button(placement?.placement === 'SEPARATE' ? 'Gewählt: Separat hinzufügen' : 'Separat hinzufügen',
          () => choosePlacement({ placement: 'SEPARATE' }), phase === 'saving')}
        {button('Auswahl abbrechen', () => { cancelChoice(); setMessage(''); }, phase === 'saving')}
      </View>}
      {transfer && <View>
        <Text style={text}>{transfer.householdId ? 'Nur deinen Anteil wieder privat führen?' : 'Diesen Artikel teilen? Die Notiz bleibt privat.'} {transfer.name}</Text>
        {button('Bestätigen', move, phase === 'saving' || (!!matches && !placement))}
        {button('Abbrechen', cancelChoice, phase === 'saving')}
      </View>}
      {!transfer && (!shared || home) && <>
      {field('Artikel', draft.name, value => edit('name', value))}
      {field('Menge', draft.quantity, value => edit('quantity', value), true)}
      {field('Einheit', draft.unit, value => edit('unit', value))}
      {shared
        ? <>
          <Text style={text}>Bedarf für {assigned?.displayName ?? (forAll ? 'alle' : 'mich')}</Text>
          <Pressable accessibilityRole="checkbox" accessibilityState={{ checked: forAll, disabled: phase === 'saving' }}
            disabled={phase === 'saving'} onPress={() => { createShared.current = null; setAssigned(undefined); setRecipients(undefined); setForAll(!forAll); }}
            style={{ minHeight: 48, justifyContent: 'center' }}><Text style={text}>{forAll ? '☑' : '☐'} Für alle</Text></Pressable>
          {button('Mitglied auswählen', selectMember, phase === 'saving')}
          {recipients && <>
            {recipients.length === 0 && <Text style={text}>Keine weiteren Mitglieder</Text>}
            {recipients.map(member => <View key={member.id}>{button('Für ' + member.displayName, () => {
              createShared.current = null; setAssigned(member); setForAll(false); setRecipients(undefined);
            })}</View>)}
            {button('Auswahl schließen', () => setRecipients(undefined))}
          </>}
          {assigned && button('Für mich', () => {createShared.current = null; setAssigned(undefined);}, phase === 'saving')}
        </>
        : field('Private Notiz (optional)', draft.privateNote, value => edit('privateNote', value))}
      {button(shared ? 'Gemeinsam hinzufügen' : 'Privat hinzufügen', save, phase === 'saving' || (!!matches && !placement))}
      </>}
  </>;
  const form = !shared ? fields : (adding || transfer) && <Modal onRequestClose={cancelAdd}>
    <ScrollView style={{backgroundColor:c.surface}} contentContainerStyle={{padding:24,gap:12}} keyboardShouldPersistTaps="handled">
      <Text accessibilityRole="header" style={{...text,fontWeight:'700'}}>{transfer ? 'Auf private Liste' : 'Gemeinsamen Artikel hinzufügen'}</Text>
      {!!message && <Text accessibilityLiveRegion="polite" style={text}>{message}</Text>}
      {fields}
      {!transfer && button('Abbrechen',cancelAdd,phase==='saving')}
    </ScrollView>
  </Modal>;
  const showList = ready && !household && shared && !!home;
  function cancelAdd() {
    if (saving.current) return;
    cancelChoice();
    setAdding(false);
    setDraft(emptyDraft);
    setAssigned(undefined);
    setForAll(false);
    setRecipients(undefined);
    setMessage('');
  }
  return <><ScrollView style={{flex:1}} keyboardShouldPersistTaps="handled" contentContainerStyle={{ padding: household || showList ? 14 : 20, gap: showList ? 6 : 12 }}>
    {showList ? <View style={{flexDirection:'row',alignItems:'center',gap:8}}>
      <Text ref={headingRef} accessibilityRole="header" style={{...text,fontWeight:'700',fontSize:21,flex:1}}>SmartPantry</Text>
      {openProfile && <Pressable accessibilityRole="button" accessibilityLabel="Mein Profil" onPress={openProfile}
        style={{minWidth:48,minHeight:48,alignItems:'center',justifyContent:'center'}}>
        <Text style={{color:c['on-action'],backgroundColor:c.action,padding:8,borderRadius:24}}>{profileInitials}</Text>
      </Pressable>}
      {openNotifications && <Pressable accessibilityRole="button" accessibilityLabel="Benachrichtigungen"
        style={{minWidth:48,minHeight:48,alignItems:'center',justifyContent:'center'}} onPress={openNotifications}>
        <Icon name="bell" color={c.action} />
      </Pressable>}
    </View> : household && home && ready ? <View style={{ flexDirection: 'row', alignItems: 'center', gap: 10 }}>
      <HouseholdButton label="Zur Übersicht" shortLabel="" icon="back" press={close} />
      <View style={{ flex: 1, gap: 3 }}><Text style={{ color: c.text, fontSize: 13 }}>Gemeinschaften</Text>
        <View style={{ flexDirection: 'row', flexWrap: 'wrap', alignItems: 'center', gap: 6 }}>
          <Text ref={headingRef} accessibilityRole="header" style={{ color: c.text, fontSize: 23, fontWeight: '700', flexShrink: 1 }}>{home.name}</Text>
          <HouseholdBadge label={home.role === 'ADMIN' ? 'Rolle: Admin' : 'Rolle: Mitglied'} />
        </View></View>
      {openProfile && <Pressable accessibilityRole="button" accessibilityLabel="Mein Profil" onPress={openProfile}
        style={{ minHeight: 48, minWidth: 48, alignItems: 'center', justifyContent: 'center' }}>
        <Text style={{ textAlign: 'center', borderRadius: 16, paddingHorizontal: 10, paddingVertical: 5,
          backgroundColor: c['success-bg'], color: c['success-text'], fontWeight: '700' }}>{profileInitials}</Text>
      </Pressable>}
    </View> : <Text ref={headingRef} accessibilityRole="header" style={{ color: c.text, fontSize: 24, fontWeight: '700' }}>
      {household ? 'Mein Haushalt' : shared ? 'Gemeinschaftsliste' : 'Meine private Einkaufsliste'}
    </Text>}
    {phase === 'loading' && <Text accessibilityLiveRegion="polite" style={text}>Daten werden geladen …</Text>}
    {phase === 'unavailable' && <Text accessibilityLiveRegion="polite" style={text}>Daten konnten nicht geladen werden.</Text>}
    {(shared || household) && cart?.revoked && <Text accessibilityLiveRegion="polite" style={text}>{cart.notice}</Text>}
    {(phase === 'unavailable' || phase === 'loading') && !household && !shared && cart?.offline &&
      button('Letzten Einkauf öffnen', switchList)}
    {!!message && <Text accessibilityLiveRegion="polite" style={text}>{message}</Text>}
    {ready && household && (home ? <>
      {openSharedList && <HouseholdButton label="Zur Gemeinschaftsliste" icon="list" tone="primary" press={openSharedList} />}
      <HouseholdManagement model={model} refresh={refresh} />
    </> : <>
      <Text style={text}>Du gehörst noch keinem Haushalt an.</Text>
      {field('Haushaltsname', name, value => { setName(value); createHousehold.current = null; setMessage(''); })}
      {button('Haushalt gründen', save, phase === 'saving')}
    </>)}
    {ready && !household && <>
      {!shared && button('Gemeinschaftsliste öffnen', switchList, phase === 'saving')}
      {!shared && items.length === 0 && <Text style={text}>Deine private Liste ist leer.</Text>}
      {!shared && items.map(item => <View key={item.id} style={{ backgroundColor: c.surface, padding: 12, borderRadius: 8 }}>
        <Text style={{ ...text, fontWeight: '700' }}>{item.name}</Text>
        <Text style={text}>{item.quantity.toLocaleString('de-DE')} {item.unit}</Text>
        {item.privateNote && <Text style={text}>{item.privateNote}</Text>}
        <Text style={text}>{item.householdName ?? 'Privat'}</Text>
        {button(item.householdId ? 'Zurück auf meine private Liste' : 'Auf die Gemeinschaftsliste verschieben',
          () => chooseTransfer(item), phase === 'saving')}
      </View>)}
      {shared && (home ? <>
        {cache && !!cart?.rejected.length && <ShoppingSyncNotice cache={cache} />}
        {positions && <ShoppingTrips key={home.id} model={model} home={home.id} initialTrips={initialTrips}
          positions={positions} refreshItems={async () => {
            if (cache) return cache.open(home.id);
            const rows = await model.getShoppingPositions(home.id);
            if (mounted.current) setPositions(rows);
          }}>
          {(trips,pick,locked) => <ShoppingPositions model={model} home={home.id} title={home.name}
            admin={home.role === 'ADMIN'} positions={cart?.home===home.id ? cart.positions : positions} trips={trips} pick={pick}
            locked={locked || phase === 'saving'} add={cart?.offline ? undefined : () => setAdding(true)}
            withdraw={item => chooseTransfer({...item,householdId:home.id})}
            refresh={refresh} />}
        </ShoppingTrips>}
      </> : <Text style={text}>Du gehörst noch keinem Haushalt an.</Text>)}
      {shared && button('Meine private Liste', switchList, phase === 'saving')}
      {form}
    </>}
    {phase === 'saving' && <Text accessibilityLiveRegion="polite" style={text}>Wird gespeichert …</Text>}
    {!shared && (phase === 'ready' || phase === 'unavailable') && button('Neu laden', refresh)}
    {shared && phase === 'unavailable' && button('Erneut versuchen',refresh)}
    {!(household && home && ready) && button('Zur Übersicht', close, phase === 'saving')}
  </ScrollView>
    {showList && !cart?.offline && <View style={{padding:8,backgroundColor:c.surface}}>
      <HouseholdButton label="Gemeinsamen Artikel hinzufügen" icon="plus" tone="primary"
        disabled={phase === 'saving'} press={() => setAdding(true)} />
    </View>}
  </>;
}
