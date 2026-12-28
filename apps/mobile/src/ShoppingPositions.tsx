import { useState } from 'react';
import { Text, View } from 'react-native';
import type { SharedItem, ShoppingPosition, ShoppingTrip } from '@smartpantry/api';
import type { CommunityModel } from './CommunityScreen';
import { Action, Entry, useCommunityColors } from './CommunityControls';

type Props = { model: CommunityModel; home: string; positions: ShoppingPosition[]; refresh: () => void };
type Editor = { kind: 'name' | 'quantity'; id: string; value: string };
const amount = (quantity: number) => quantity.toLocaleString('de-DE', { maximumFractionDigits: 3 });
export function ShoppingPositions({ model, home, positions, refresh }: Props) {
  const c = useCommunityColors();
  const [expanded, setExpanded] = useState('');
  const [trips, setTrips] = useState<ShoppingTrip[]>([]);
  const [editor, setEditor] = useState<Editor>();
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  async function open(id: string) {
    setError('');
    setEditor(undefined);
    if (expanded === id) { setExpanded(''); return; }
    setBusy(true);
    try { setTrips(await model.getShoppingTrips(home)); setExpanded(id); }
    catch { setError('Die aktuellen Einkaufsmengen konnten nicht geladen werden.'); }
    finally { setBusy(false); }
  }
  function free(row: SharedItem) {
    const taken = trips.flatMap(trip => trip.items).filter(line => line.itemId === row.id)
      .reduce((sum, line) => sum + Math.round(line.quantity * 1000), 0);
    return Math.max(0, Math.round(row.quantity * 1000) - taken) / 1000;
  }
  async function save() {
    if (!editor || busy) return;
    setBusy(true);
    setError('');
    try {
      if (editor.kind === 'name') {
        const name = editor.value.trim();
        if (!name || [...name].length > 120) throw new Error('Gib einen Namen mit höchstens 120 Zeichen ein.');
        await model.renameShoppingPosition(home, editor.id, name);
      } else {
        const quantity = Number(editor.value.replace(',', '.'));
        if (!/^\d+(?:[.,]\d{1,3})?$/.test(editor.value) || quantity > 999999999.999)
          throw new Error('Gib eine Menge ab 0 mit höchstens drei Nachkommastellen ein.');
        await model.setOwnOpenQuantity(home, editor.id, quantity);
      }
      setEditor(undefined);
      refresh();
    } catch (reason) { setError(reason instanceof Error ? reason.message : 'Speichern fehlgeschlagen.'); }
    finally { setBusy(false); }
  }
  return <View style={{ gap: 8 }}>
    {!!error && <Text style={{ color: c.text }} accessibilityLiveRegion="polite">{error}</Text>}
    {positions.map(position => <View key={position.id}>
      <Action label={position.name + ' · ' + amount(position.quantity) + ' ' + position.unit + ' · Anteile'}
        disabled={busy} press={() => void open(position.id)} />
      {expanded === position.id && <>
        <Action label="Gemeinsame Bezeichnung ändern" disabled={busy}
          press={() => setEditor({kind: 'name', id: position.id, value: position.name})} />
        {position.shares.map(row => <View key={row.id}>
          <Text style={{color: c.text}}>{row.ownerName ?? 'Für alle'} · {amount(free(row))} {row.unit} offen</Text>
          {trips.flatMap(trip => trip.items.filter(line => line.itemId === row.id).map(line =>
            <Text key={trip.id} style={{color: c.text}}>{amount(line.quantity)} {row.unit} im Korb von {trip.shopperName}</Text>))}
          {row.recipient === 'SELF' && <Action label="Eigene offene Menge ändern" disabled={busy}
            press={() => setEditor({kind: 'quantity', id: row.id, value: String(free(row))})} />}
        </View>)}
        {editor && <>
          <Entry label={editor.kind === 'name' ? 'Gemeinsame Bezeichnung' : 'Meine offene Menge'} value={editor.value}
            decimal={editor.kind === 'quantity'} change={value => setEditor({...editor, value})} disabled={busy} />
          <Action label="Änderung speichern" press={() => void save()} disabled={busy} />
          <Action label="Änderung verwerfen" press={() => setEditor(undefined)} disabled={busy} />
        </>}
      </>}
    </View>)}
  </View>;
}
