import { type ComponentRef, type Ref, useEffect, useRef, useState } from 'react';
import { BackHandler, Pressable, ScrollView, Text, TextInput, useColorScheme, View } from 'react-native';
import type { createAccount, Household, PrivateItem } from '@smartpantry/api';
import tokens from '@smartpantry/design-system/native';

export type CommunityModel = Pick<ReturnType<typeof createAccount>,
  'getHousehold' | 'householdCreation' | 'getPrivateItems' | 'privateItemCreation'>;
type Props = { model: CommunityModel; household: boolean; close: () => void; headingRef: Ref<ComponentRef<typeof Text>> };
const emptyDraft = { name: '', quantity: '1', unit: 'Stück', privateNote: '' };

export function CommunityScreen({ model, household, close, headingRef }: Props) {
  const c = tokens[useColorScheme() === 'dark' ? 'dark' : 'light'];
  const [home, setHome] = useState<Household | null>(null);
  const [items, setItems] = useState<PrivateItem[]>([]);
  const [name, setName] = useState('');
  const [draft, setDraft] = useState(emptyDraft);
  const [phase, setPhase] = useState<'loading' | 'ready' | 'saving' | 'unavailable'>('loading');
  const [message, setMessage] = useState('');
  const [reload, setReload] = useState(0);
  const mounted = useRef(false);
  const saving = useRef(false);
  const createHousehold = useRef<ReturnType<CommunityModel['householdCreation']> | null>(null);
  const createItem = useRef<ReturnType<CommunityModel['privateItemCreation']> | null>(null);

  useEffect(() => {
    const subscription = BackHandler.addEventListener('hardwareBackPress', () => {
      if (!saving.current) close();
      return true;
    });
    return () => subscription.remove();
  }, [close]);

  useEffect(() => {
    let active = true;
    mounted.current = true;
    async function load() {
      try {
        if (household) {
          const value = await model.getHousehold();
          if (active) setHome(value);
        } else {
          const values = await model.getPrivateItems();
          if (active) setItems(values);
        }
        if (active) setPhase('ready');
      } catch {
        if (active) setPhase('unavailable');
      }
    }
    void load();
    return () => { active = false; mounted.current = false; };
  }, [model, household, reload]);

  function refresh() {
    setPhase('loading');
    setReload(value => value + 1);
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
    } catch {
      if (mounted.current) {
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
    setDraft(previous => ({ ...previous, [key]: value }));
    setMessage('');
  }
  const ready = phase === 'ready' || phase === 'saving';
  return <ScrollView keyboardShouldPersistTaps="handled" contentContainerStyle={{ padding: 20, gap: 12 }}>
    <Text ref={headingRef} accessibilityRole="header" style={{ color: c.text, fontSize: 24, fontWeight: '700' }}>
      {household ? 'Mein Haushalt' : 'Meine private Einkaufsliste'}
    </Text>
    {phase === 'loading' && <Text accessibilityLiveRegion="polite" style={text}>Daten werden geladen …</Text>}
    {phase === 'unavailable' && <Text accessibilityLiveRegion="polite" style={text}>Daten konnten nicht geladen werden.</Text>}
    {!!message && <Text accessibilityLiveRegion="polite" style={text}>{message}</Text>}
    {ready && household && (home ? <>
      <Text style={text}>{home.name}</Text>
      <Text style={text}>{home.role === 'ADMIN' ? 'Rolle: Admin' : 'Rolle: Mitglied'}</Text>
    </> : <>
      <Text style={text}>Du gehörst noch keinem Haushalt an.</Text>
      {field('Haushaltsname', name, value => { setName(value); createHousehold.current = null; setMessage(''); })}
      {button('Haushalt gründen', save, phase === 'saving')}
    </>)}
    {ready && !household && <>
      {items.length === 0 && <Text style={text}>Deine private Liste ist leer.</Text>}
      {items.map(item => <View key={item.id} style={{ backgroundColor: c.surface, padding: 12, borderRadius: 8 }}>
        <Text style={{ ...text, fontWeight: '700' }}>{item.name}</Text>
        <Text style={text}>{item.quantity.toLocaleString('de-DE')} {item.unit}</Text>
        {item.privateNote && <Text style={text}>{item.privateNote}</Text>}
      </View>)}
      {field('Artikel', draft.name, value => edit('name', value))}
      {field('Menge', draft.quantity, value => edit('quantity', value), true)}
      {field('Einheit', draft.unit, value => edit('unit', value))}
      {field('Private Notiz (optional)', draft.privateNote, value => edit('privateNote', value))}
      {button('Privat hinzufügen', save, phase === 'saving')}
    </>}
    {phase === 'saving' && <Text accessibilityLiveRegion="polite" style={text}>Wird gespeichert …</Text>}
    {(phase === 'ready' || phase === 'unavailable') && button('Neu laden', refresh)}
    {button('Zur Übersicht', close, phase === 'saving')}
  </ScrollView>;
}
