import { act, fireEvent, render, screen } from '@testing-library/react-native';
import type { SharedItem, ShoppingTrip } from '@smartpantry/api';
import { CommunityScreen, type CommunityModel } from './CommunityScreen';
import { OfflineShopping, type CartStorage, type SavedCart } from './OfflineShopping';
import { ShoppingCache } from './ShoppingCache';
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

test('Offline-Kaltstart, erster Haken, Korrektur und Rückgabe ohne Serverkauf', async () => {
  const {cache,create,model,server,storage}=setup();
  server();
  await cache.open('home');
  const restarted=create();
  await restarted.restoreLocal();
  await render(<OfflineListScreen cache={restarted} />);
  await fireEvent.press(screen.getByRole('checkbox',{name:/Oliven · 3 Glas/}));
  expect(await screen.findByText('Ausstehende Änderungen: 1')).toBeVisible();
  expect(screen.getByRole('button',{name:'Einkauf abschließen'})).toBeDisabled();
  await fireEvent.press(screen.getByText('Menge korrigieren · Oliven'));
  await fireEvent.changeText(screen.getByLabelText('Oliven für alle (Glas)'),'2');
  await fireEvent.press(screen.getByText('Menge speichern'));
  expect(await screen.findByRole('checkbox',{name:/Oliven · 1 Glas/})).toBeVisible();
  await fireEvent.press(screen.getByText('Entfernen aus dem Korb · Oliven'));
  expect(await screen.findByRole('checkbox',{name:/Oliven · 3 Glas/})).toBeVisible();
  expect((await storage.read())?.cards).toEqual([]);
  expect(model.shoppingTripCreation).not.toHaveBeenCalled();
});

test('Rückkehr zur Einkaufsliste ohne Netz führt im selben Sitzungskontext wieder zum letzten Korb', async () => {
  const { cache, model } = await queued();
  const disconnected = { ...model, getPrivateItems: async () => { throw missing(); }, getHousehold: async () => { throw missing(); } };
  await render(<ShoppingCache.Provider value={cache}><CommunityScreen model={disconnected as unknown as CommunityModel}
    household={false} close={() => {}} headingRef={null} /></ShoppingCache.Provider>);
  await fireEvent.press(await screen.findByRole('button', {name: 'Letzten Einkauf öffnen'}));
  expect(await screen.findByLabelText('Oliven für alle · 1 Glas offen')).toBeVisible();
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
  expect(screen.getByLabelText('Offlineoliven für alle · 2 Glas offen')).toBeVisible();
  expect(screen.getByLabelText('Brot für alle · 3 Stück offen')).toBeVisible();
  expect(screen.getByText('Ausstehende Änderungen: 2')).toBeVisible();
  await act(() => restarted.change('home',localTrip,row.id,0.5));
  expect(model.setTripQuantity).not.toHaveBeenCalled();
  confirmSession();
  model.syncShoppingField.mockResolvedValue({status:'CONFLICT',version:2});
  await act(() => restarted.connectivity(true));
  expect(screen.getByText(/Verworfener Wert: Offlineoliven/)).toBeVisible();
  expect(screen.getByText(/Abgleich abgeschlossen/)).toHaveStyle({color:'#166534',backgroundColor:'#dcfce7'});
  expect(screen.getByText(/Verworfener Wert: Offlineoliven/)).toHaveStyle({color:'#004C87'});
  expect(screen.getByLabelText('Oliven für alle · 2,5 Glas offen')).toBeVisible();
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

test('Milchkonflikt nach Neustart blockiert Brot nicht und wird nicht automatisch wiederholt', async()=>{
  const {cache,model,create,server,storage}=setup();
  server();
  const first={...row,quantity:1};
  const second={...row,id:'lisa',quantity:3};
  let shares=[first,second];
  model.getShoppingPositions.mockImplementation(async()=>[{...row,shares},{...bread,shares:[bread]}]);
  const sync=model.getShoppingSyncState;
  model.getShoppingSyncState=async()=>({...await sync(),trips:await model.getShoppingTrips(),revision:2});
  const applyShoppingCard=jest.fn(async(_home:string,action:{positionId:string})=>{
    if (action.positionId===row.id) throw Object.assign(Error('Geändert'),{status:409});
    server({...initial,items:[{...line(3),itemId:bread.id,name:'Brot'}]});
  });
  Object.assign(model,{applyShoppingCard});
  await cache.open('home');
  await cache.connectivity(false);
  await cache.card({positionId:row.id,expected:shares.map(r=>({itemId:r.id,quantity:r.quantity}))});
  await cache.card({positionId:bread.id,expected:[{itemId:bread.id,quantity:3}]});
  shares=shares.map(r=>({...r,quantity:2}));
  const next=create();
  await next.open();
  expect(next.snapshot().conflicts).toEqual(['Oliven']);
  expect(next.snapshot().trips[0].items.map(r=>r.itemId)).toEqual(['brot']);
  expect((await storage.read())?.cards).toEqual([]);
  await next.open();
  expect(applyShoppingCard).toHaveBeenCalledTimes(2);
});

test('Verlorene Kartenantwort wird mit derselben ID nach Neustart geprüft',async()=>{
  const {model,cache,create,server,storage}=setup();
  const sync=model.getShoppingSyncState;
  model.getShoppingSyncState=async()=>({...await sync(),trips:await model.getShoppingTrips(),revision:2});
  const applyShoppingCard=jest.fn().mockImplementationOnce(async()=>{
    server({...initial,items:[line(3)]});
    throw missing();
  }).mockResolvedValueOnce({code:'REPLAY'});
  Object.assign(model,{applyShoppingCard});
  await cache.open('home');
  await cache.card({positionId:row.id,expected:[{itemId:row.id,quantity:3}]});
  expect((await storage.read())?.cards?.[0].attempted).toBe(true);
  const next=create();
  await next.open();
  expect(applyShoppingCard.mock.calls[0]).toEqual(applyShoppingCard.mock.calls[1]);
  expect(next.snapshot().trips[0].items).toEqual([line(3)]);
});
