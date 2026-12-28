import { type ComponentRef, type Ref, useEffect, useRef, useState } from 'react';
import { BackHandler, Pressable, ScrollView, Text, useColorScheme } from 'react-native';
import type { AccountNotification, createAccount } from '@smartpantry/api';
import { purchaseNotice } from '@smartpantry/api';
import tokens from '@smartpantry/design-system/native';

type Props = {
  model: ReturnType<typeof createAccount>;
  close: () => void;
  openSharedList: () => void;
  headingRef: Ref<ComponentRef<typeof Text>>;
};

export function Notifications({ model, close, openSharedList, headingRef }: Props) {
  const c = tokens[useColorScheme() === 'dark' ? 'dark' : 'light'];
  const [rows, setRows] = useState<AccountNotification[] | null>(null);
  const [error, setError] = useState('');
  const [attempt, setAttempt] = useState(0);
  const view = useRef(0);
  useEffect(() => {
    let active = true;
    setRows(null);
    setError('');
    model.getNotifications().then(result => {if (active) setRows(result);})
      .catch(() => {if (active) setError('Die Hinweise konnten nicht geladen werden.');});
    return () => {active = false; view.current++;};
  }, [model, attempt]);
  useEffect(() => {
    const sub = BackHandler.addEventListener('hardwareBackPress', () => {close(); return true;});
    return () => sub.remove();
  }, [close]);
  async function open(id: string) {
    const requestView = view.current;
    try {
      const current = await model.getHousehold();
      if (requestView !== view.current) return;
      if (current?.id === id && current.role === 'ADMIN') return openSharedList();
      setRows(rows => (rows ?? []).map(row => row.householdId === id ? {...row,householdId:null} : row));
    } catch {if (requestView === view.current) setError('Das Haushaltsziel konnte nicht geprüft werden.');}
  }
  const action = (label: string, handler: () => void) => <Pressable accessibilityRole="button"
    style={{minHeight:48,justifyContent:'center',paddingHorizontal:8}} onPress={handler}>
    <Text style={{color:c.action,fontSize:17}}>{label}</Text></Pressable>;
  return <ScrollView contentContainerStyle={{padding:16,gap:12,backgroundColor:c.surface}}>
    <Text ref={headingRef} accessibilityRole="header" style={{color:c.text,fontSize:24}}>Benachrichtigungen</Text>
    {!!error && <Text accessibilityLiveRegion="polite" style={{color:c.text}}>{error}</Text>}
    {rows === null ? !error && <Text accessibilityLiveRegion="polite" style={{color:c.text}}>Hinweise werden geladen …</Text> :
      rows.length === 0 ? <Text style={{color:c.text}}>Du hast keine Hinweise.</Text> : rows.map(row =>
        <Notice key={row.id} row={row} color={c.text} action={row.householdId ?
          action('Gemeinschaftsliste ansehen', () => {if (row.householdId) void open(row.householdId);}) : null} />)}
    {action('Hinweise aktualisieren', () => setAttempt(n => n + 1))}
    {action('Zurück zur Übersicht', close)}
  </ScrollView>;
}

function Notice({ row, color, action }: { row: AccountNotification; color: string; action: React.ReactNode }) {
  const purchase = purchaseNotice(row.kind);
  if (purchase) return <>
    <Text accessibilityRole="header" style={{color,fontSize:18}}>Entscheidung zu deinem Einkauf</Text>
    <Text style={{color}}>{purchase}</Text>
    <Text style={{color}}>{new Date(row.createdAt).toLocaleString('de-DE')}</Text>
  </>;
  if (row.kind === 'SHOPPING_CONFLICT') return <>
    <Text accessibilityRole="header" style={{color,fontSize:18}}>🔵 Änderung überschrieben</Text>
    {row.discardedValue && <Text style={{color}}>Dein verworfener Wert: {row.discardedValue}</Text>}
    <Text style={{color}}>{new Date(row.createdAt).toLocaleString('de-DE')}</Text>
  </>;
  return <>
    <Text accessibilityRole="header" style={{color,fontSize:18}}>Offene Mengen prüfen</Text>
    <Text style={{color}}>Ein Mitglied hat den Haushalt verlassen. Die gemeinsamen Mengen bleiben erhalten.</Text>
    <Text style={{color}}>{new Date(row.createdAt).toLocaleString('de-DE')}</Text>
    {action ?? <Text style={{color}}>Das Ziel ist nicht mehr verfügbar.</Text>}
  </>;
}
