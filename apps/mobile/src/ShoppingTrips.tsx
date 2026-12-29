import { type ReactNode, useEffect, useRef, useState } from 'react';
import { Modal, ScrollView, Text, View } from 'react-native';
import type { SharedItem, ShoppingPosition, ShoppingTrip, TripQuantity } from '@smartpantry/api';
import type { CommunityModel } from './CommunityScreen';
import { Action, Entry, useCommunityColors } from './CommunityControls';
import { useShoppingCache } from './ShoppingCache';

type Props = {
  initialTrips?: ShoppingTrip[];
  children?: (trips: ShoppingTrip[], pick: (row: ShoppingPosition) => void, locked: boolean) => ReactNode;
  model: CommunityModel; home: string; items: SharedItem[]; refreshItems: () => Promise<void>;
};
type Review = { trip: ShoppingTrip; quantities: Record<string, string> };
const amount = (quantity: number) => quantity.toLocaleString('de-DE', { maximumFractionDigits: 3 });
const recipient = (row: { name: string; ownerName: string | null }) => row.name + ' für ' + (row.ownerName ?? 'alle');
function parseQuantity(value: string, maximum: number) {
  const parsed = Number(value.replace(',', '.'));
  if (!/^\d+(?:[.,]\d{1,3})?$/.test(value) || parsed > maximum) {
    throw new Error('Gib eine Menge von 0 bis ' + amount(maximum) + ' mit höchstens drei Nachkommastellen ein.');
  }
  return parsed;
}

export function ShoppingTrips({ model, home, items: listItems, refreshItems, initialTrips, children }: Props) {
  const c = useCommunityColors();
  const [scope, setScope] = useState<ShoppingPosition>();
  const [opened, setOpened] = useState(!!initialTrips);
  const [onlineTrips, setTrips] = useState<ShoppingTrip[]>(initialTrips ?? []);
  const { cache, view } = useShoppingCache();
  const cart = view?.home === home ? view : null;
  const trips = cart?.trips ?? onlineTrips;
  const items = cart?.items ?? listItems;
  const [loaded, setLoaded] = useState(!!initialTrips);
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState('');
  const [selected, setSelected] = useState('');
  const [quantity, setQuantity] = useState('');
  const [review, setReview] = useState<Review>();
  const [discard, setDiscard] = useState(false);
  const create = useRef<ReturnType<CommunityModel['shoppingTripCreation']> | undefined>(undefined);
  const mounted = useRef(false);
  const locked = useRef(false);
  useEffect(() => { mounted.current = true; return () => { mounted.current = false; }; }, []);
  const mine = trips.find(trip => trip.mine);
  const item = items.find(row => row.id === selected);
  function available(row: SharedItem) {
    const elsewhere = trips.filter(trip => !trip.mine).flatMap(trip => trip.items)
      .filter(line => line.itemId === row.id).reduce((sum, line) => sum + Math.round(line.quantity * 1000), 0);
    return Math.max(0, Math.round(row.quantity * 1000) - elsewhere) / 1000;
  }
  function remaining(row: SharedItem) {
    const marked = mine?.items.find(line => line.itemId === row.id)?.quantity ?? 0;
    return Math.max(0, Math.round(1000 * available(row)) - Math.round(1000 * marked)) / 1000;
  }
  function clearDraft() {
    setScope(undefined);
    setSelected('');
    setReview(undefined);
    setDiscard(false);
  }
  async function reload() {
    if (cache) {
      await cache.open(home);
      if (mounted.current && !cache.snapshot().offline) await refreshItems();
      if (mounted.current) setLoaded(true);
      return;
    }
    const [current] = await Promise.all([model.getShoppingTrips(home), refreshItems()]);
    if (mounted.current) { setTrips(current); setLoaded(true); }
  }
  async function run(work: () => Promise<void>) {
    if (locked.current) return;
    locked.current = true;
    setBusy(true);
    setMessage('');
    try { await work(); }
    catch (error) {
      if (!mounted.current) return;
      setMessage(error instanceof Error ? error.message : 'Bitte lade den aktuellen Stand.');
      if ((error as {status?: number})?.status === 409) {
        clearDraft();
        create.current = undefined;
        try { await reload(); } catch { if (mounted.current) setLoaded(false); }
      }
    } finally { locked.current = false; if (mounted.current) setBusy(false); }
  }
  const action = (label: string, press: () => void, disabled = false) =>
    <Action label={label} press={press} disabled={disabled || busy} />;
  const caption = (value: string) => <Text style={{ color: c.text }}>{value}</Text>;
  async function saveQuantity() {
    if (!mine || !item) return;
    const value = parseQuantity(quantity, available(item));
    if (cache) {
      await cache.change(home, mine, item.id, value);
      if (mounted.current) clearDraft();
      return;
    }
    const updated = await model.setTripQuantity(home, mine.id, item.id, value, mine.version);
    if (!mounted.current) return;
    setTrips(previous => previous.map(trip => trip.id === updated.id ? updated : trip));
    setMessage(updated.notice === 'ALREADY_MARKED' ? 'Diese Menge ist bereits in deinem Korb.' :
      value ? 'Menge im eigenen Korb gespeichert.' : 'Haken zurückgenommen.');
    clearDraft();
  }
  function beginReview(trip: ShoppingTrip) {
    setSelected('');
    setReview({ trip, quantities: Object.fromEntries(trip.items.map(line => [line.itemId, String(line.quantity)])) });
  }
  async function finish() {
    if (!review) return;
    const selected: TripQuantity[] = review.trip.items.map(row => ({
      itemId: row.itemId, quantity: parseQuantity(review.quantities[row.itemId], row.quantity)
    })).filter(row => row.quantity > 0);
    if (!selected.length) throw new Error('Gib mindestens eine gekaufte Menge ein.');
    await model.completeTrip(home, review.trip.id, review.trip.version, selected);
    if (!mounted.current) return;
    clearDraft();
    setTrips(previous => previous.filter(trip => trip.id !== review.trip.id));
    setMessage('Dein Einkauf ist abgeschlossen.');
    if (cache) await cache.open(home);
    await refreshItems();
  }
  if (!opened) return action('Einkäufe öffnen', () => { setOpened(true); void run(reload); });
  const notice = scope ? (cart?.selectionNotice ?? cart?.notice) : cart?.notice;
  const controls = <View style={{ gap: 8 }}>
    {scope && <>
      {caption(scope.name + ' · Anteil auswählen')}
      {action('Abbrechen', clearDraft)}
    </>}
    <Text accessibilityRole="header" style={{ color: c.text, fontSize: 20 }}>Einkäufe</Text>
    {loaded && !trips.length && caption('Noch keine Einkäufe.')}
    {!!message && <Text accessibilityLiveRegion="polite" style={{ color: c.text }}>{message}</Text>}
    {!!notice && <Text accessibilityLiveRegion="polite" style={notice.startsWith('Abgleich abgeschlossen.') ?
      {color:c['success-text'],backgroundColor:c['success-bg']} : {color:c.text}}>{notice}</Text>}
    {cart?.offline && <Text accessibilityLiveRegion="polite" style={{ color: c.text }}>Offline · Änderungen bleiben auf diesem Gerät.</Text>}
    {!!cart?.changes.length && <Text accessibilityLiveRegion="polite" style={{ color: c.text }}>Ausstehende Änderungen: {cart.changes.length}</Text>}
    {cart?.changes.filter(change => change.conflict).map(change => {
      const row = items.find(row => row.id === change.itemId);
      const label = row ? recipient(row) : 'Entfernter Artikel';
      return <View key={change.itemId}>{caption(label + ' · gewünschte Menge ' + amount(change.quantity) +
        '. Der Stand hat sich geändert. Prüfe den aktuellen Korb.')}
        {action('Lokale Änderung verwerfen · ' + label, () => void run(() => cache!.discardConflict(change.itemId)))}</View>;
    })}
    {loaded && <>
      {!scope && trips.filter(trip => !trip.mine).map(trip => <View key={trip.id}>
        {caption('Einkauf von ' + trip.shopperName)}
        {trip.items.map(row => <Text key={row.itemId} style={{ color: c.text }}>
          {recipient(row)} · {amount(row.quantity)} {row.unit} im Korb von {trip.shopperName}
        </Text>)}
      </View>)}
      {!mine ? action('Einkauf starten', () => void run(async () => {
        create.current ??= model.shoppingTripCreation(home);
        const trip = await create.current();
        create.current = undefined;
        if (cache) await cache.open(home);
        if (mounted.current) setTrips(previous => [...previous.filter(row => row.id !== trip.id), trip]);
      })) : <>
        {caption('Mein Einkauf')}
        {cart?.groups.map(group => {
          const rest = items.filter(row => group.shares.includes(row.id))
            .reduce((sum, row) => sum + Math.round(1000 * remaining(row)), 0) / 1000;
          return <Text key={group.id} style={{ color: c.text }}>{group.name + ' · gemeinsam noch offen: ' + amount(rest) + ' ' + group.unit}</Text>;
        })}
        {!mine.items.length && caption('Dein Korb ist leer.')}
        {mine.items.map(row => {
          const demand = items.find(item => item.id === row.itemId);
          return <View key={row.itemId}>
            {caption(recipient(row) + ' · ' + amount(row.quantity) + ' ' + row.unit + ' in meinem Korb')}
            {demand && caption(recipient(row) + ' · noch offen: ' + amount(remaining(demand)) + ' ' + row.unit)}
          </View>;
        })}
        {review ? <>
          {caption('Auswahl prüfen. Mit Menge 0 bleibt der gesamte Anteil offen.')}
          {review.trip.items.map(row => <Entry key={row.itemId} decimal label={'Gekaufte Menge · ' + recipient(row)}
            disabled={busy} value={review.quantities[row.itemId]} change={value =>
              setReview({ ...review, quantities: { ...review.quantities, [row.itemId]: value } })} />)}
          {action('Fertig', () => void run(finish), cart?.offline || !!cart?.changes.length)}
          {action('Abbrechen', clearDraft)}
        </> : discard ? <>
          {caption('Alle Haken deines Einkaufs freigeben?')}
          {action('Verwerfen bestätigen', () => void run(async () => {
            await model.discardTrip(home, mine.id);
            if (cache) await cache.open(home);
            if (mounted.current) { setTrips(previous => previous.filter(trip => trip.id !== mine.id)); clearDraft(); }
          }), cart?.offline || !!cart?.changes.length)}
          {action('Abbrechen', clearDraft)}
        </> : <>
          {items.filter(row => !scope || scope.shares.some(share => share.id === row.id)).map(row => <View key={row.id}>{action(recipient(row) + ' auswählen', () => {
            setSelected(row.id);
            setQuantity(String(mine.items.find(line => line.itemId === row.id)?.quantity ?? Math.min(1, available(row))));
          })}</View>)}
          {item && <>
            {caption('Für deinen Korb verfügbar: ' + amount(available(item)) + ' ' + item.unit)}
            <Entry label={'Menge im Korb · ' + recipient(item)} value={quantity} change={setQuantity} disabled={busy} decimal />
            {action('Menge speichern', () => void run(saveQuantity))}
          </>}
          {!scope && action('Einkauf abschließen', () => beginReview(mine), !mine.items.length || cart?.offline || !!cart?.changes.length)}
          {!scope && action('Einkauf verwerfen', () => { setSelected(''); setDiscard(true); }, cart?.offline || !!cart?.changes.length)}
        </>}
      </>}
    </>}
    {!scope && action('Einkäufe aktualisieren', () => { clearDraft(); void run(reload); })}
  </View>;
  return <>
    {children?.(trips, position => {
      clearDraft();
      setMessage('');
      setScope(position);
    }, busy || !!review || discard || !loaded)}
    {scope ? <Modal onRequestClose={() => { if (!busy) clearDraft(); }}>
      <ScrollView style={{backgroundColor:c.surface}} keyboardShouldPersistTaps="handled" contentContainerStyle={{padding:24}}>
        {controls}
      </ScrollView>
    </Modal> : controls}
  </>;
}
