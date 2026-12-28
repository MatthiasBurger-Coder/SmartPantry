import { act, fireEvent, render, screen } from '@testing-library/react-native';
import type { SharedItem, ShoppingTrip } from '@smartpantry/api';
import { CommunityScreen, type CommunityModel } from './CommunityScreen';
import { OfflineShopping, type CartStorage, type SavedCart } from './OfflineShopping';
import { ShoppingCache } from './ShoppingCache';
import { ShoppingTrips } from './ShoppingTrips';

const row: SharedItem = { id: 'oliven', name: 'Oliven', quantity: 3, unit: 'Glas', recipient: 'ALL', ownerName: null };
const bread = { ...row, id: 'brot', name: 'Brot', unit: 'Stück' };
const initial: ShoppingTrip = { id: 'korb', version: 1, items: [], mine: true, shopperName: 'Alex', status: 'OPEN' };
const line = (quantity: number) => ({ itemId: row.id, name: row.name, quantity, unit: row.unit, ownerName: null });
const missing = () => Object.assign(Error('Keine Antwort'), { code: 'CONNECTION_UNCONFIRMED' });
function setup() {
  let encoded: string | null = null;
  const storage: CartStorage = {
    hasPending: async owner => {
      const saved = await storage.read();
      return saved?.owner === owner && saved.changes.length > 0;
    },
    read: async () => encoded ? JSON.parse(encoded) as SavedCart : null,
    write: async value => { encoded = value && JSON.stringify(value); }
  };
  let trip = initial;
  const model = {
    activeAccountId: jest.fn(() => 'alex'), snapshot: () => ({screen: 'account'}),
    getHouseholdMembers: jest.fn(async () => ({id: 'home', membershipId: 'beitritt-1', name: 'Testhaushalt'})),
    getShoppingPositions: jest.fn(async () => [row, bread].map(item => ({ ...item, shares: [item] }))),
    getShoppingTrips: jest.fn(async (): Promise<ShoppingTrip[]> => [trip]),
    setTripQuantity: jest.fn(async (_home: string, _trip: string, item: string, quantity: number, version: number) => {
      expect(version).toBe(trip.version);
      const rows = trip.items.filter(line => line.itemId !== item);
      const details = item === row.id ? row : bread;
      if (quantity) rows.push({ itemId: item, quantity, name: details.name, unit: details.unit, ownerName: null });
      trip = { ...trip, items: rows, version: version + 1 };
      return trip;
    })
  };
  const create = () => new OfflineShopping(model as unknown as CommunityModel, storage);
  return { cache: create(), create, model, storage, server: (next: ShoppingTrip) => { trip = next; } };
}
async function queued() {
  const env = setup();
  await env.cache.open('home');
  await env.cache.connectivity(false);
  await env.cache.change('home', initial, row.id, 2);
  return env;
}

test('Netzverlust und Korrektur ergeben einen dauerhaften Zielwert pro Anteil, mehrere Anteile übertragen eigene Folgeversionen', async () => {
  const { cache, create, model, storage } = await queued();
  await cache.change('home', initial, row.id, 0.5);
  await cache.change('home', initial, bread.id, 1);
  expect(cache.snapshot().trips[0].items.map(line => line.quantity)).toEqual([0.5, 1]);
  expect(model.setTripQuantity).not.toHaveBeenCalled();
  const restarted = create();
  model.getHouseholdMembers.mockRejectedValueOnce(missing());
  await expect(restarted.open()).rejects.toThrow();
  expect(restarted.snapshot().items).toEqual([]);
  expect((await storage.read())?.changes).toHaveLength(2);
  await restarted.open();
  await restarted.open();
  expect(model.setTripQuantity.mock.calls).toEqual([['home', initial.id, row.id, 0.5, 1], ['home', initial.id, bread.id, 1, 2]]);
  expect((await storage.read())?.changes).toEqual([]);
  expect(restarted.snapshot().notice).toBe('Abgleich abgeschlossen.');
  const reopened = create();
  await reopened.open('home');
  expect(reopened.snapshot().notice).toBe('Abgleich abgeschlossen.');
});

test('Antwortverlust nach Speichern wird ohne zweiten Schreibzugriff erkannt, Rücknahme wird als absolute Null gespeichert', async () => {
  const { cache, model, server, storage } = await queued();
  model.setTripQuantity.mockImplementationOnce(async () => {
    server({...initial, items: [line(2)], version: 2});
    throw missing();
  });
  await cache.connectivity(true);
  expect(cache.snapshot().offline).toBe(true);
  await cache.open();
  expect(cache.snapshot().changes).toHaveLength(0);
  expect(model.setTripQuantity).toHaveBeenCalledTimes(1);
  await cache.connectivity(false);
  await cache.change('home', cache.snapshot().trips[0], row.id, 0);
  expect(cache.snapshot().trips[0].items).toEqual([]);
  expect((await storage.read())?.changes[0].quantity).toBe(0);
  await cache.connectivity(true);
  expect(model.setTripQuantity).toHaveBeenLastCalledWith('home', initial.id, row.id, 0, 2);
});

test('Abweichender Serverstand bleibt sichtbar und unverändert, Verwerfen löst den Konflikt ausdrücklich', async () => {
  const { cache, model, server } = await queued();
  server({...initial, items: [line(1)], version: 2});
  await cache.connectivity(true);
  expect(cache.snapshot().changes[0]).toMatchObject({quantity: 2, conflict: true});
  expect(cache.snapshot().trips[0].items[0].quantity).toBe(1);
  await cache.open();
  expect(model.setTripQuantity).not.toHaveBeenCalled();
  await cache.discardConflict(row.id);
  expect(cache.snapshot().changes).toEqual([]);
});

test.each(['Ausschluss', 'Wiedereintritt', 'Kontowechsel'])('%s entfernt alte Mengen und freigabepflichtige Daten vor der Übertragung', async reason => {
  const { cache, model, storage } = await queued();
  if (reason === 'Ausschluss') model.getHouseholdMembers.mockRejectedValueOnce(Object.assign(Error(), {status: 403}));
  if (reason === 'Wiedereintritt') model.getHouseholdMembers.mockResolvedValueOnce({id: 'home', membershipId: 'neu', name: 'Testhaushalt'});
  if (reason === 'Kontowechsel') model.activeAccountId.mockReturnValue('lisa');
  await cache.connectivity(true);
  expect(await storage.read()).toBeNull();
  expect(cache.snapshot().items).toEqual([]);
  expect(cache.snapshot().trips).toEqual([]);
  expect(cache.snapshot().revoked).toBe(reason !== 'Kontowechsel');
  expect(model.setTripQuantity).not.toHaveBeenCalled();
});

test('Abgelaufene Sitzung kann keine weiteren lokalen Änderungen speichern', async () => {
  const { cache, model, storage } = await queued();
  model.activeAccountId.mockImplementation(() => { throw Error('Sitzung prüfen'); });
  await expect(cache.change('home', initial, row.id, 3)).rejects.toThrow('Sitzung prüfen');
  expect((await storage.read())?.changes[0].quantity).toBe(2);
});

test('Einkaufsansicht zeigt die offline gespeicherte Menge, ausstehende Änderung und gesperrten Abschluss', async () => {
  const { cache, model } = setup();
  model.getShoppingPositions.mockResolvedValue([{ ...row, shares: [row, { ...row, id: 'mara', ownerName: 'Mara', quantity: 1 }] }]);
  await render(<ShoppingCache.Provider value={cache}><ShoppingTrips model={model as unknown as CommunityModel}
    home="home" items={[row]} refreshItems={async () => {}} /></ShoppingCache.Provider>);
  const press = async (label: string) => fireEvent.press(await screen.findByRole('button', {name: label}));
  await press('Einkäufe öffnen');
  await screen.findByText('Mein Einkauf');
  await act(() => cache.connectivity(false));
  await press('Oliven für alle auswählen');
  await fireEvent.changeText(screen.getByLabelText('Menge im Korb · Oliven für alle'), '2');
  await press('Menge speichern');
  await screen.findByText('Ausstehende Änderungen: 1');
  expect(screen.getByText('Oliven für alle · 2 Glas in meinem Korb')).toBeVisible();
  expect(screen.getByText('Oliven für alle · noch offen: 1 Glas')).toBeVisible();
  expect(screen.getByText('Oliven · gemeinsam noch offen: 2 Glas')).toBeVisible();
  expect(screen.getByRole('button', {name: 'Einkauf abschließen'})).toBeDisabled();
  await act(() => cache.connectivity(true));
  expect(screen.queryByText('Ausstehende Änderungen: 1')).toBeNull();
  expect(screen.getByRole('button', {name: 'Einkauf abschließen'})).toBeEnabled();
  expect(screen.getByText(/Abgleich abgeschlossen/)).toBeVisible();
});

test('Rückkehr zur Einkaufsliste ohne Netz führt im selben Sitzungskontext wieder zum letzten Korb', async () => {
  const { cache, model } = await queued();
  const disconnected = { ...model, getPrivateItems: async () => { throw missing(); }, getHousehold: async () => { throw missing(); } };
  await render(<ShoppingCache.Provider value={cache}><CommunityScreen model={disconnected as unknown as CommunityModel}
    household={false} close={() => {}} headingRef={null} /></ShoppingCache.Provider>);
  await fireEvent.press(await screen.findByRole('button', {name: 'Letzten Einkauf öffnen'}));
  await fireEvent.press(await screen.findByRole('button', {name: 'Einkäufe öffnen'}));
  expect(await screen.findByText('Oliven für alle · 2 Glas in meinem Korb')).toBeVisible();
  expect(screen.getByText('Ausstehende Änderungen: 1')).toBeVisible();
});
