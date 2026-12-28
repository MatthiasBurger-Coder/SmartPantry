import { act, fireEvent, render, screen } from '@testing-library/react-native';
import type { SharedItem, ShoppingTrip } from '@smartpantry/api';
import { CommunityScreen, type CommunityModel } from './CommunityScreen';
import { OfflineShopping, type CartStorage, type SavedCart } from './OfflineShopping';
import { ShoppingCache } from './ShoppingCache';
import { ShoppingPositions } from './ShoppingPositions';
import { ShoppingTrips } from './ShoppingTrips';
import { OfflineListScreen } from './OfflineListScreen';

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
  let trip: ShoppingTrip | undefined = initial;
  let screenName = 'account';
  let sequence = 0;
  const model = {
    activeAccountId: jest.fn(() => 'alex'), snapshot: () => ({screen: screenName}),
    activeShoppingAccountId: () => model.activeAccountId(),
    bindShoppingScope: jest.fn(async () => {}),
    localShoppingScope: jest.fn(async () => ({home:'home',membership:'beitritt-1',owner:'alex',until:Date.now()+60000})),
    restoreShoppingSession: jest.fn(async () => { screenName = 'offlineShopping'; return true; }),
    getHouseholdMembers: jest.fn(async () => ({id: 'home', membershipId: 'beitritt-1', name: 'Testhaushalt'})),
    getShoppingPositions: jest.fn(async () => [row, bread].map(item => ({ ...item, shares: [item] }))),
    getShoppingSyncState: async () => ({positions:await model.getShoppingPositions(),versions:{},membershipId:'beitritt-1',serverTime:new Date().toISOString()}),
    syncShoppingField: jest.fn(async (_home:string, _event:unknown) => ({status:'APPLIED',version:1})),
    shoppingTripCreation: jest.fn((_home:string,_key:string) => async () => { trip ??= initial; return trip; }),
    getShoppingTrips: jest.fn(async (): Promise<ShoppingTrip[]> => trip ? [trip] : []),
    setTripQuantity: jest.fn(async (_home: string, _trip: string, item: string, quantity: number, version: number, _eventId: string, _membership: string) => {
      if (!trip) throw new Error('Einkauf fehlt');
      if (trip.items.some(i=>i.itemId===item && i.quantity===quantity)) return trip;
      expect(version).toBe(trip.version);
      const rows = trip.items.filter(line => line.itemId !== item);
      const details = item === row.id ? row : bread;
      if (quantity) rows.push({ itemId: item, quantity, name: details.name, unit: details.unit, ownerName: null });
      trip = { ...trip, items: rows, version: version + 1 };
      return trip;
    })
  };
  const create = () => new OfflineShopping(model as unknown as CommunityModel, storage, () => 'intent-'+(++sequence));
  return { cache: create(), create, model, storage, confirmSession: () => { screenName = 'account'; },
    server: (next?: ShoppingTrip) => { trip = next; } };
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
  expect(model.setTripQuantity.mock.calls.map(args=>args.slice(0,5))).toEqual([['home', initial.id, row.id, 0.5, 1], ['home', initial.id, bread.id, 1, 2]]);
  expect((await storage.read())?.changes).toEqual([]);
  expect(restarted.snapshot().notice).toBe('Abgleich abgeschlossen.');
  const reopened = create();
  await reopened.open('home');
  expect(reopened.snapshot().notice).toBe('Abgleich abgeschlossen.');
});

test('Antwortverlust wiederholt dieselbe Haken-ID und Version, Rücknahme wird als absolute Null gespeichert', async () => {
  const { cache, model, server, storage } = await queued();
  model.setTripQuantity.mockImplementationOnce(async () => {
    server({...initial, items: [line(2)], version: 2});
    throw missing();
  });
  await cache.connectivity(true);
  expect(cache.snapshot().offline).toBe(true);
  await cache.open();
  expect(cache.snapshot().changes).toHaveLength(0);
  expect(model.setTripQuantity.mock.calls[0]).toEqual(model.setTripQuantity.mock.calls[1]);
  await cache.connectivity(false);
  await cache.change('home', cache.snapshot().trips[0], row.id, 0);
  expect(cache.snapshot().trips[0].items).toEqual([]);
  expect((await storage.read())?.changes[0].quantity).toBe(0);
  await cache.connectivity(true);
  expect(model.setTripQuantity).toHaveBeenLastCalledWith('home', initial.id, row.id, 0, 2,expect.any(String),'beitritt-1');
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
  expect(await screen.findByText('Oliven für alle · offen: 1 Glas · im eigenen Korb: 2')).toBeVisible();
  expect(screen.getByText('Ausstehende Änderungen: 1')).toBeVisible();
});

test('Kaltstart ohne vorherigen Einkauf behält die ganze Liste, Haken und Korrekturen. Abgleich startet genau einen Korb.', async () => {
  const {cache,model,create,server,storage,confirmSession} = setup();
  server();
  await cache.open('home');
  const key = (await storage.read())!.startKey;
  expect(key).toBeTruthy();
  expect(cache.snapshot().trips).toEqual([]);
  await cache.connectivity(false);
  const localTrip = cache.snapshot().trips[0];
  await cache.change('home',localTrip,row.id,1);
  await cache.field('NAME',row.id,'Offlineoliven');
  const restarted = create();
  await expect(restarted.restoreLocal()).resolves.toBe(true);
  await render(<OfflineListScreen cache={restarted} />);
  expect(screen.getByText('Offlineoliven für alle · offen: 2 Glas · im eigenen Korb: 1')).toBeVisible();
  expect(screen.getByText('Brot für alle · offen: 3 Stück · im eigenen Korb: 0')).toBeVisible();
  expect(screen.getByText('Ausstehende Änderungen: 2')).toBeVisible();
  await act(() => restarted.change('home',localTrip,row.id,0.5));
  expect(model.setTripQuantity).not.toHaveBeenCalled();
  confirmSession();
  model.syncShoppingField.mockResolvedValue({status:'CONFLICT',version:2});
  await act(() => restarted.connectivity(true));
  expect(screen.getByText(/Verworfener Wert: Offlineoliven/)).toBeVisible();
  expect(screen.getByText(/Abgleich abgeschlossen/)).toHaveStyle({color:'#166534',backgroundColor:'#dcfce7'});
  expect(screen.getByText(/Verworfener Wert: Offlineoliven/)).toHaveStyle({color:'#004C87'});
  expect(screen.getByText('Oliven für alle · offen: 2,5 Glas · im eigenen Korb: 0,5')).toBeVisible();
  await act(() => restarted.open());
  expect(model.shoppingTripCreation.mock.calls).toEqual([['home',key]]);
  expect(model.setTripQuantity.mock.calls.map(args=>args.slice(0,5))).toEqual([['home','korb','oliven',0.5,1]]);
  expect(model.syncShoppingField).toHaveBeenCalledTimes(1);
  model.syncShoppingField.mockResolvedValue({status:'APPLIED',version:3});
  await fireEvent.press(screen.getByRole('button',{name:'Erneut anwenden · Offlineoliven'}));
  expect(screen.queryByText(/Verworfener Wert/)).toBeNull();
  expect(model.syncShoppingField.mock.calls[0][1]).not.toMatchObject({eventId:(model.syncShoppingField.mock.calls[1][1] as {eventId:string}).eventId});
});

test.each([0,5])('Eine spätere offene Mengenkorrektur folgt dem Haken und übernimmt nur dessen eigene Feldrevision · %s', async previousVersion => {
  const {cache,model} = await queued();
  await cache.field('OPEN_QUANTITY',row.id,0.5);
  await cache.change('home',initial,row.id,1);
  expect(cache.snapshot().positions.find(p=>p.id===row.id)?.quantity).toBe(2.5);
  const calls:string[]=[];
  model.setTripQuantity.mockImplementation(async (_h,_t,item,q,v) => {
    calls.push('Haken '+q);
    return {...initial,items:[{...line(q),itemId:item}],version:v+1,quantityTransition:{previousVersion,version:10+v}};
  });
  model.syncShoppingField.mockImplementation(async (_h,event) => {
    calls.push('Menge');
    expect(event).toMatchObject({field:'OPEN_QUANTITY',value:0.5,baseVersion:previousVersion===0?11:0});
    return {status:'APPLIED',version:12};
  });
  await cache.connectivity(true);
  expect(calls).toEqual(['Haken 2','Menge','Haken 1']);
});

test('Verlorene Feldantwort verwendet dieselbe Ereignis-ID, unpassende lokale Mitgliedschaft zeigt keine Zeilen', async () => {
  const {cache,model,storage,create} = setup();
  await cache.open('home');
  await cache.connectivity(false);
  await cache.field('OPEN_QUANTITY',row.id,2);
  const saved = await storage.read();
  model.localShoppingScope.mockResolvedValueOnce({owner:'alex',home:'home',membership:'anderer Beitritt',until:Date.now()+10000});
  const other = create();
  await expect(other.restoreLocal()).resolves.toBe(false);
  expect(other.snapshot().positions).toEqual([]);
  model.syncShoppingField.mockRejectedValueOnce(missing());
  await cache.connectivity(true);
  await cache.open();
  expect(model.syncShoppingField.mock.calls[0][1]).toEqual(model.syncShoppingField.mock.calls[1][1]);
  expect(model.syncShoppingField.mock.calls[0][1]).toMatchObject({eventId:saved?.fields?.[0].eventId,value:2});
  expect((await storage.read())?.fields ?? []).toEqual([]);
});

test('#99 · Kartendialog übernimmt keine vorherige Mengenbestätigung aus dem Cache', async () => {
  const { cache, model } = setup();
  await cache.open('home');
  const service = model as unknown as CommunityModel;
  const positions = await model.getShoppingPositions();
  await render(<ShoppingCache.Provider value={cache}>
    <ShoppingTrips home="home" model={service} items={[row,bread]} initialTrips={[initial]} refreshItems={async () => {}}>
      {(trips,pick,locked) => <ShoppingPositions home="home" admin={false} model={service} positions={positions}
        trips={trips} pick={pick} locked={locked} refresh={async () => {}} />}
    </ShoppingTrips>
  </ShoppingCache.Provider>);
  const card = (name:string) => screen.getByRole('checkbox',{name:name+' · Anteil für meinen Einkauf auswählen'});
  const press = async (name:string) => fireEvent.press(await screen.findByRole('button',{name}));
  const success = 'Menge im eigenen Korb gespeichert.';
  await fireEvent.press(card('Oliven'));
  await press('Oliven für alle auswählen');
  await press('Menge speichern');
  expect(await screen.findByText(success)).toBeVisible();
  expect(card('Oliven')).toBeChecked();
  for (const name of ['Brot','Oliven']) {
    await fireEvent.press(card(name));
    expect(screen.queryByText(success)).toBeNull();
    await press(name+' für alle auswählen');
    expect(screen.queryByText(success)).toBeNull();
    await press('Abbrechen');
    expect(screen.getByText(success)).toBeVisible();
    expect(card('Brot')).not.toBeChecked();
    expect(model.setTripQuantity).toHaveBeenCalledTimes(1);
  }
  await fireEvent.press(card('Brot'));
  await press('Brot für alle auswählen');
  await press('Menge speichern');
  expect(card('Brot')).toBeChecked();
  expect(model.setTripQuantity).toHaveBeenCalledTimes(2);
  expect(screen.getByText(success)).toBeVisible();
});

test('#99 · Abgleich und Warnung bleiben von der Mengenbestätigung getrennt', async () => {
  const { cache } = await queued();
  await cache.connectivity(true);
  expect(cache.snapshot().notice).toBe('Abgleich abgeschlossen. Menge im eigenen Korb gespeichert.');
  expect(cache.snapshot().selectionNotice).toBe('Abgleich abgeschlossen.');
  await cache.change('home',cache.snapshot().trips[0],row.id,2);
  expect(cache.snapshot().notice).toBe('Diese Menge ist bereits in deinem Korb.');
  expect(cache.snapshot().selectionNotice).toBe('');
  await cache.change('home',cache.snapshot().trips[0],row.id,0);
  expect(cache.snapshot().notice).toBe('Haken zurückgenommen.');
  expect(cache.snapshot().selectionNotice).toBe('');

  const ended = await queued();
  ended.server(undefined);
  await ended.cache.connectivity(true);
  const view = ended.cache.snapshot();
  expect(view.selectionNotice).toContain('Der Einkauf ist beendet.');
  expect(view.selectionNotice).toContain('Abgleich abgeschlossen.');
  expect(view.notice).toBe(view.selectionNotice);
  expect(ended.model.setTripQuantity).not.toHaveBeenCalled();
});
