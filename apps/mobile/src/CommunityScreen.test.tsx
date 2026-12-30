import { act, fireEvent, render, screen, waitFor } from '@testing-library/react-native';
import { BackHandler, Dimensions, Linking, Share } from 'react-native';
import { Account } from './Account';
import { ShoppingPositions } from './ShoppingPositions';
import { CommunityScreen, type CommunityModel } from './CommunityScreen';

// Diese Tests isolieren die Formulare vom SQLite-Speicher. OfflineShopping.test prüft den Cache.
jest.mock('./ShoppingCache',()=>({...jest.requireActual('./ShoppingCache'),useShoppingCache:()=>({cache:null,view:null})}));
jest.mock('expo-network', () => ({ addNetworkStateListener: () => ({ remove: jest.fn() }) }));
jest.mock('expo-secure-store', () => ({
  getItemAsync: async (key: string) => key === 'sp-token' ? 'test-session' : null,
  setItemAsync: jest.fn(), deleteItemAsync: jest.fn()
}));
jest.mock('expo-crypto', () => {
  let sequence = 0;
  return { randomUUID: () => 'aaaaaaaa-aaaa-4aaa-8aaa-' + String(sequence++).padStart(12, '0') };
});

const json = (body: object, status = 200) => new Response(JSON.stringify(body), { status });
const empty = () => new Response(null, { status: 204 });
const press = async (label: string) => fireEvent.press(await screen.findByRole('button', { name: label }));
const fill = async (label: string, value: string) => fireEvent.changeText(screen.getByLabelText(label), value);

async function overview() {
  jest.spyOn(Linking, 'getInitialURL').mockResolvedValue(null);
  const request = jest.fn().mockResolvedValueOnce(json({
    id: 'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa', displayName: 'Alex'
  }));
  await render(<Account request={(url,options)=>String(url).endsWith('/me/overview')
    ? Promise.resolve(json({shopping:{total:0,shared:0,today:0,preview:[]},household:null,notifications:0}))
    : request(url,options)} diagnose={jest.fn()} />);
  expect(await screen.findByRole('header', { name: 'Guten Morgen, Alex!' })).toBeVisible();
  return request;
}

afterEach(() => jest.restoreAllMocks());

test('Eigener gemeinsamer Artikel bleibt persönlich, „Für alle“ wird getrennt angelegt', async () => {
  const request = await overview();
  const home = { id: 'hh', name: 'Zuhause', role: 'MEMBER' };
  const own = { id: 'milk', name: 'Milch', quantity: 1, unit: 'Liter', recipient: 'SELF', ownerName: 'Alex' };
  const personal = { ...own, householdId: home.id, householdName: home.name, privateNote: 'Nur privat' };
  request.mockResolvedValueOnce(json([personal]));
  await press('Zur Einkaufsliste');
  await screen.findByText('Nur privat');
  const milk = {...own, shares:[own]};
  request.mockResolvedValueOnce(json(home)).mockResolvedValueOnce(json([milk])).mockResolvedValueOnce(json([]));
  await press('Gemeinschaftsliste öffnen');
  await screen.findByLabelText('Milch · 1 Liter · Anteile');
  await press('Artikel hinzufügen');
  expect(screen.queryByText('Nur privat')).toBeNull();
  await fill('Artikel', 'Wasser');
  await fireEvent.press(screen.getByRole('checkbox', {name: /Für alle/}));
  const water = {id:'water',name:'Wasser',quantity:1,unit:'Stück',recipient:'ALL',ownerName:null};
  request.mockResolvedValueOnce(json(water, 201)).mockResolvedValueOnce(json(home))
    .mockResolvedValueOnce(json([milk,{...water,shares:[water]}])).mockResolvedValueOnce(json([]));
  await press('Gemeinsam hinzufügen');
  await screen.findByLabelText('Wasser · 1 Stück · Anteile');
  expect(JSON.parse(request.mock.calls.find(([,opts]) => opts.method === 'POST')![1].body).recipient).toBe('ALL');
  await press('Auf private Liste · Milch für Alex');
  request.mockResolvedValueOnce(empty()).mockResolvedValueOnce(json(home)).mockResolvedValueOnce(json([])).mockResolvedValueOnce(json([]));
  await press('Bestätigen');
  await screen.findByText('Die gemeinsame Liste ist leer.');
  expect(request.mock.calls.some(([url, opts]) => url.endsWith('/milk/sharing') && opts.method === 'DELETE')).toBe(true);
});

test('F06 · Für Lisa erfassen sendet ihre konkrete Mitgliedschaft', async () => {
  const home = {id:'h',name:'Zuhause',role:'MEMBER'};
  const model = {getHousehold:jest.fn().mockResolvedValue(home),getShoppingPositions:jest.fn().mockResolvedValue([]),getShoppingTrips:jest.fn().mockResolvedValue([]),
    getHouseholdMembers:jest.fn().mockResolvedValue({...home,membershipId:'writer',members:[
      {id:'writer',displayName:'Alex',role:'MEMBER'}, {id:'lisa',displayName:'Lisa',role:'MEMBER'}]}),
    sharedItemCreation:jest.fn(() => async () => ({id:'i',name:'Glas',unit:'Stück',quantity:1,recipient:'MEMBER',ownerName:'Lisa'}))
  } as unknown as CommunityModel;
  await render(<CommunityScreen model={model} initialShared household={false} close={jest.fn()} headingRef={null} />);
  await screen.findByText('Die gemeinsame Liste ist leer.');
  await press('Gemeinsamen Artikel hinzufügen');
  await fill('Artikel','Glas');
  await press('Mitglied auswählen');
  await press('Für Lisa');
  await press('Gemeinsam hinzufügen');
  await screen.findByText('Artikel gespeichert.');
  expect(model.sharedItemCreation).toHaveBeenCalledWith('h',{name:'Glas',quantity:1,unit:'Stück',recipient:'MEMBER',membershipId:'lisa'});
  expect(screen.queryByRole('button',{name:'Zurück auf meine private Liste'})).toBeNull();
});

test('F06 · der Erfasser bearbeitet gemeinsame Mengen, Admins auch fremde Anteile und gemischte Positionen', async () => {
  const model = {getShoppingTrips:jest.fn().mockResolvedValue([]),setOwnOpenQuantity:jest.fn().mockResolvedValue(null),
    removeShoppingPosition:jest.fn().mockResolvedValue(null)} as unknown as CommunityModel;
  const sample = {id:'glass',name:'Glas',quantity:2,unit:'Stück',shares:[
    {id:'l',name:'Glas',quantity:1,unit:'Stück',recipient:'MEMBER' as const,ownerName:'Lisa'},
    {id:'a',name:'Glas',quantity:1,unit:'Stück',recipient:'ALL' as const,ownerName:null}]};
  const panel = (admin:boolean) => <ShoppingPositions model={model} admin={admin} home="h" positions={[sample]} refresh={jest.fn()} />;
  const view = await render(panel(false));
  expect(screen.getByLabelText('Glas · 2 Stück · Anteile')).toBeExpanded();
  expect(screen.queryByRole('button',{name:'Glas für Lisa · offene Menge ändern'})).toBeNull();
  expect(screen.queryByRole('button',{name:'Entfernen · Glas'})).toBeNull();
  await press('Glas für alle · offene Menge ändern');
  await fill('Neue offene Menge','0');
  await press('Änderung speichern');
  expect(model.setOwnOpenQuantity).toHaveBeenCalledWith('h','a',0,undefined);
  await view.rerender(panel(true));
  await press('Glas für Lisa · offene Menge ändern');
  await fill('Neue offene Menge','3');
  await press('Änderung speichern');
  expect(model.setOwnOpenQuantity).toHaveBeenCalledWith('h','l',3,undefined);
  await press('Entfernen · Glas');
  await press('Änderung verwerfen');
  expect(model.removeShoppingPosition).not.toHaveBeenCalled();
  await press('Entfernen · Glas');
  await press('Entfernen bestätigen');
  expect(model.removeShoppingPosition).toHaveBeenCalledWith('h','glass');
});

test('Haushalt entsteht erst bei Bestätigung, Android-Zurück verwirft den ersten Entwurf', async () => {
  const back = jest.spyOn(BackHandler, 'addEventListener');
  const request = await overview();
  request.mockResolvedValueOnce(empty());
  await press('Gemeinschaften');
  expect(await screen.findByText('Du gehörst noch keinem Haushalt an.')).toBeVisible();
  await fill('Haushaltsname', 'Verworfen');
  await act(() => {
    expect(back.mock.calls.at(-1)![1]({ type: 'hardwareBackPress', timeStamp: Date.now() })).toBe(true);
  });
  expect(request.mock.calls.map(([, options]) => options.method)).toEqual(['GET', 'GET']);
  request.mockResolvedValueOnce(empty());
  await press('Gemeinschaften');
  expect(await screen.findByLabelText('Haushaltsname')).toHaveDisplayValue('');
  await fill('Haushaltsname', 'Zuhause');
  request.mockResolvedValueOnce(json({ id: 'test-home', name: 'Zuhause', role: 'ADMIN' }, 201));
  await press('Haushalt gründen');
  expect(await screen.findByText('Rolle: Admin')).toBeVisible();
  expect(screen.getByText('Zuhause')).toBeVisible();
  expect(request).toHaveBeenCalledWith('/api/v1/me/household', expect.objectContaining({
    method: 'POST', body: JSON.stringify({ name: 'Zuhause' }),
    headers: expect.objectContaining({ Authorization: 'Bearer test-session', 'Idempotency-Key': expect.any(String) })
  }));
});

test('Antwortverlust beim Teilrückzug wiederholt denselben Auftrag nur für diesen Bedarf', async () => {
  const request = await overview();
  const row = { id: 'my-item', householdId: 'home', householdName: 'Zuhause', name: 'Milch', quantity: 2, unit: 'Liter' };
  request.mockResolvedValueOnce(json([row]));
  await press('Zur Einkaufsliste');
  await press('Zurück auf meine private Liste');
  request.mockRejectedValueOnce(Error('Verbindung unterbrochen'));
  await press('Bestätigen');
  await screen.findByText(/Speichern wurde nicht bestätigt/);
  request.mockResolvedValueOnce(empty()).mockResolvedValueOnce(json([row, { ...row, id: 'returned', householdId: null, householdName: null }]));
  await press('Bestätigen');
  await screen.findByText('Privat');
  const retried = request.mock.calls.filter(([url, opts]) => url.endsWith('/my-item/sharing') && opts.method === 'DELETE');
  expect(retried).toHaveLength(2);
  expect(retried[0][1].headers['Idempotency-Key']).toBeTruthy();
  expect(retried[1][1].headers['Idempotency-Key']).toBe(retried[0][1].headers['Idempotency-Key']);
});

test('Gleiche Gläser werden erst nach ausdrücklicher Auswahl zusammengefasst', async () => {
  const request = await overview();
  const home = { id: 'hh', name: 'Zuhause', role: 'MEMBER' };
  const glass = { id: 'lisa', name: 'Oliven', quantity: 1, unit: 'Glas', recipient: 'MEMBER', ownerName: 'Lisa' };
  const own = { ...glass, id: 'alex', recipient: 'SELF', ownerName: 'Alex' };
  const position = { id: 'position', name: 'Oliven', unit: 'Glas', quantity: 1, shares: [glass] };
  request.mockResolvedValueOnce(json([]));
  await press('Zur Einkaufsliste');
  request.mockResolvedValueOnce(json(home)).mockResolvedValueOnce(json([position])).mockResolvedValueOnce(json([]));
  await press('Gemeinschaftsliste öffnen');
  await screen.findByLabelText('Oliven · 1 Glas · Anteile');
  await press('Artikel hinzufügen');
  await fill('Artikel', 'Oliven');
  await fill('Einheit', 'Glas');
  request.mockResolvedValueOnce(json({code: 'MATCH_FOUND'}, 409)).mockResolvedValueOnce(json([position]));
  await press('Gemeinsam hinzufügen');
  await press('Separat hinzufügen');
  const before = request.mock.calls.length;
  await press('Auswahl abbrechen');
  expect(request.mock.calls).toHaveLength(before);
  request.mockResolvedValueOnce(json({code: 'MATCH_FOUND'}, 409)).mockResolvedValueOnce(json([position]));
  await press('Gemeinsam hinzufügen');
  await press('Zusammenfassen mit Oliven · 1 Glas (Position 1)');
  request.mockResolvedValueOnce(json(own, 201)).mockResolvedValueOnce(json(home))
    .mockResolvedValueOnce(json([{...position, quantity: 2, shares: [glass, own]}])).mockResolvedValueOnce(json([]));
  await press('Gemeinsam hinzufügen');
  await screen.findByLabelText('Oliven · 2 Glas · Anteile');
  const create = request.mock.calls.filter(([,opts]) => opts.method === 'POST').at(-1)!;
  expect(JSON.parse(create[1].body)).toMatchObject({placement: 'COMBINE', positionId: 'position'});
  await screen.findByLabelText('Oliven für Lisa · 1 Glas offen');
  await screen.findByLabelText('Oliven für Alex · 1 Glas offen');
  await press('Oliven für Alex · offene Menge ändern');
  await fill('Meine offene Menge', '0');
  request.mockResolvedValueOnce(empty()).mockResolvedValueOnce(json(home)).mockResolvedValueOnce(json([position])).mockResolvedValueOnce(json([]));
  await press('Änderung speichern');
  await screen.findByLabelText('Oliven · 1 Glas · Anteile');
  const edit = request.mock.calls.find(([url]) => url.endsWith('/alex/open-quantity'));
  expect(edit?.[1].body).toBe(JSON.stringify({quantity: 0}));
});

test('Admin kann die personalisierte Einladung teilen, ersetzen und widerrufen', async () => {
  const share = jest.spyOn(Share, 'share').mockResolvedValue({ action: Share.sharedAction, activityType: undefined });
  const request = await overview();
  const home = { id: 'hh', name: 'Zuhause', role: 'ADMIN' };
  const details = { ...home, membershipId: 'aa', personalName: null, members: [{ id: 'aa', displayName: 'Alex', role: 'ADMIN' }] };
  const token = 'A'.repeat(43);
  const inv = { id: 'inv', email: 'lisa@example.invalid', expiresAt: '2027-01-01T10:00:00Z' };
  request.mockResolvedValueOnce(json(home)).mockResolvedValueOnce(json(details)).mockResolvedValueOnce(json([]));
  await press('Gemeinschaften');
  await screen.findByText('Mitglieder (1)');
  expect(screen.getByRole('button', { name: 'Gemeinschaften', selected: true })).toBeVisible();
  expect(screen.getByRole('button', { name: 'Zur Gemeinschaftsliste' })).toBeVisible();
  expect(screen.queryByLabelText('E-Mail-Adresse der eingeladenen Person')).toBeNull();
  await press('Gemeinsamen Namen ändern');
  await fill('Gemeinsamer Name', 'Entwurf');
  await press('Abbrechen');
  await press('Gemeinsamen Namen ändern');
  expect(screen.getByLabelText('Gemeinsamer Name')).toHaveDisplayValue('Zuhause');
  await press('Abbrechen');
  await press('Mitglied einladen');
  await fill('E-Mail-Adresse der eingeladenen Person', inv.email);
  request.mockResolvedValueOnce(json({ invitation: inv, linkPath: '/invite#' + token }, 201))
    .mockResolvedValueOnce(json(details)).mockResolvedValueOnce(json([inv]));
  await press('Einladung erstellen');
  await press('Link teilen');
  expect(share).toHaveBeenCalledWith({ message: 'smartpantry://invite#' + token });
  await press('Einladung für ' + inv.email + ' bearbeiten');
  const changed = { ...inv, email: 'sam@example.invalid' };
  await fill('E-Mail-Adresse der eingeladenen Person', changed.email);
  request.mockResolvedValueOnce(json({ invitation: changed, linkPath: '/invite#' + 'B'.repeat(43) }, 201))
    .mockResolvedValueOnce(json(details)).mockResolvedValueOnce(json([changed]));
  await press('Einladung ersetzen');
  await press('Einladung für ' + changed.email + ' widerrufen');
  request.mockResolvedValueOnce(empty()).mockResolvedValueOnce(json(details)).mockResolvedValueOnce(json([]));
  await press('Bestätigen');
  await waitFor(() => expect(screen.queryByRole('button', { name: 'Einladung für ' + changed.email + ' widerrufen' })).toBeNull());
  expect(request.mock.calls.filter(([url, opts]) => url.endsWith('/invitations/inv') && opts.method === 'DELETE')).toHaveLength(1);
});

test('Einladungslink kehrt nach der Anmeldung zur Vorschau zurück und erteilt Rechte erst bei Beitritt', async () => {
  const token = 'C'.repeat(43);
  jest.spyOn(Linking, 'getInitialURL').mockResolvedValue('smartpantry://invite#' + token);
  const request = jest.fn().mockResolvedValueOnce(new Response(null, {status: 401}));
  await render(<Account request={request} diagnose={jest.fn()} />);
  await screen.findByText(/eingeladenen E-Mail-Adresse/);
  await fill('E-Mail-Adresse', 'lisa@example.invalid');
  await fill('Passwort', 'synthetic-password');
  request.mockResolvedValueOnce(json({ id: 'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa', displayName: 'Lisa', token: 'test' }))
    .mockResolvedValueOnce(json({ householdName: 'Zuhause', inviterDisplayName: 'Alex' }));
  await press('Anmelden');
  await screen.findByText('Alex lädt dich in „Zuhause“ ein.');
  expect(request.mock.calls.some(([url]) => url.endsWith('/accept'))).toBe(false);
  request.mockResolvedValueOnce(json({ id: 'home', name: 'Zuhause', role: 'MEMBER' }));
  await press('Beitreten');
  await screen.findByText('Du gehörst jetzt zum Haushalt „Zuhause“.');
  expect(request.mock.lastCall[1].body).toBe(JSON.stringify({token}));
});

test('Einladung bleibt über Registrierung, E-Mail-Bestätigung und Anmeldung erhalten', async () => {
  const token = 'D'.repeat(43);
  const id = 'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa';
  jest.spyOn(Linking, 'getInitialURL').mockResolvedValue('smartpantry://invite#' + token);
  const request = jest.fn().mockResolvedValueOnce(new Response(null, {status: 401}));
  await render(<Account request={request} diagnose={jest.fn()} />);
  await screen.findByText(/eingeladenen E-Mail-Adresse/);
  request.mockResolvedValueOnce(json({ text: 'Testbedingungen', version: 'v1' }));
  await press('Konto erstellen');
  await fill('Anzeigename', 'Lisa');
  await fill('E-Mail-Adresse', 'lisa@example.invalid');
  await fill('Passwort', 'synthetic-password');
  await fireEvent.press(screen.getByRole('checkbox'));
  request.mockResolvedValueOnce(json({ id }, 201));
  await press('Konto erstellen');
  await screen.findByLabelText('Bestätigungscode');
  await fill('Bestätigungscode', '01234567');
  request.mockResolvedValueOnce(empty());
  await press('E-Mail bestätigen');
  await screen.findByText(/Du kannst dich jetzt anmelden/);
  await fill('Passwort', 'synthetic-password');
  request.mockResolvedValueOnce(json({ id, displayName: 'Lisa', token: 'test' }))
    .mockResolvedValueOnce(json({ householdName: 'Zuhause', inviterDisplayName: 'Alex' }));
  await press('Anmelden');
  await screen.findByText('Alex lädt dich in „Zuhause“ ein.');
  await press('Ablehnen');
  await screen.findByRole('header', { name: 'Guten Morgen, Lisa!' });
  expect(request.mock.calls.some(([url]) => url.endsWith('/accept'))).toBe(false);
});

test('Auflösung prüft jede betroffene Menge und sendet die Entscheidung erst nach Bestätigung', async () => {
  const request = await overview();
  const home = { id: 'hh', name: 'Zuhause', role: 'ADMIN' };
  const members = { ...home, membershipId: 'aa', personalName: null, members: [] };
  const preview = { ...home, version: 'stand', memberCount: 2, personalItemCount: 2, commonItemCount: 1, reservationCount: 1,
    trips:[{id:'trip',version:3,shopperName:'Lisa',items:[{itemId:'glas',name:'Glas',unit:'Stück',quantity:1,ownerName:'Lisa'}]}] };
  request.mockResolvedValueOnce(json(home)).mockResolvedValueOnce(json(members)).mockResolvedValueOnce(json([]));
  await press('Gemeinschaften');
  request.mockResolvedValueOnce(json(preview));
  await press('Haushalt auflösen');
  await screen.findByText('Einkauf von Lisa');
  expect(screen.getByRole('button', { name: 'Auflösung bestätigen' })).toBeDisabled();
  await press('Alle Haken freigeben');
  await press('Auflösung abbrechen');
  request.mockResolvedValueOnce(json(preview));
  await press('Haushalt auflösen');
  expect(request.mock.calls.some(([, options]) => options.method === 'POST')).toBe(false);
  await press('Alles gekauft');
  request.mockResolvedValueOnce(empty()).mockResolvedValueOnce(empty());
  await press('Auflösung bestätigen');
  await screen.findByText('Du gehörst noch keinem Haushalt an.');
  expect(request.mock.calls.find(([, options]) => options.method === 'POST')?.[1].body)
    .toBe(JSON.stringify({ id: home.id, version: preview.version, confirm: true, decisions:[{tripId:'trip',version:3,items:[{itemId:'glas',quantity:1}]}] }));
});

test('Private Liste lädt nach Antwortverlust und wiederholt nur manuell mit demselben Schlüssel', async () => {
  const request = await overview();
  request.mockResolvedValueOnce(json([]));
  await press('Zur Einkaufsliste');
  expect(await screen.findByText('Deine private Liste ist leer.')).toBeVisible();
  await fill('Artikel', 'Kaffee');
  await fill('Menge', '0,5');
  await fill('Einheit', 'kg');
  await fill('Private Notiz (optional)', 'Nur für Alex');
  const item = { id: 'coffee', name: 'Kaffee', quantity: 0.5, unit: 'kg', privateNote: 'Nur für Alex' };
  request.mockRejectedValueOnce(Error()).mockResolvedValueOnce(json([item]));
  await press('Privat hinzufügen');
  expect(await screen.findByText('Kaffee')).toBeVisible();
  expect(screen.getByText('Nur für Alex')).toBeVisible();
  expect(request.mock.calls.map(([, options]) => options.method)).toEqual(['GET', 'GET', 'POST', 'GET']);
  request.mockResolvedValueOnce(json(item));
  await press('Privat hinzufügen');
  expect(await screen.findByText('Artikel gespeichert.')).toBeVisible();
  expect(screen.getAllByText('Kaffee')).toHaveLength(1);
  const posts = request.mock.calls.filter(([, options]) => options.method === 'POST');
  expect(posts[0][1].headers['Idempotency-Key']).toBeTruthy();
  expect(posts[1][1].headers['Idempotency-Key']).toEqual(posts[0][1].headers['Idempotency-Key']);
  expect(JSON.parse(posts[0][1].body)).toEqual({ name: 'Kaffee', quantity: 0.5, unit: 'kg', privateNote: 'Nur für Alex' });
  request.mockResolvedValueOnce(new Response(null, { status: 401 }));
  await press('Neu laden');
  expect(await screen.findByRole('button', { name: 'Anmelden' })).toBeVisible();
  expect(screen.queryByText('Nur für Alex')).toBeNull();
});

test('#95 · ganze Karten filtern, Übernahme aller Anteile mit beiden Hinzufügen-Einstiegen', async () => {
  const olive = {name:'Marktoliven',unit:'Glas',quantity:1};
  const lisa = {...olive,id:'l',recipient:'MEMBER',membershipId:'li',ownerName:'Lisa'};
  const alex = {...olive,id:'a',recipient:'SELF',membershipId:'al',ownerName:'Alex'};
  const positions = [
    {...olive,id:'o',quantity:2,shares:[alex,lisa]},
    {name:'Brot',id:'b',quantity:1,unit:'Stück',shares:[{...alex,name:'Brot',id:'b1',unit:'Stück'}]},
    {name:'Milch',id:'m',quantity:1,unit:'Liter',shares:[{name:'Milch',id:'m1',quantity:1,unit:'Liter',recipient:'ALL',ownerName:null}]}
  ];
  const trip = {id:'t',mine:true,version:4,items:[]};

  const applyShoppingCard=jest.fn();
  const model = {getHousehold:async () => ({id:'home',name:'Zuhause',role:'MEMBER'}),
    getShoppingPositions:async () => positions, getShoppingTrips:async () => [trip], applyShoppingCard,getShoppingSyncState:async()=>({membershipId:'al'})} as unknown as CommunityModel;
  await render(<CommunityScreen model={model} initialShared household={false} close={jest.fn()} headingRef={null} />);
  for (const action of ['Artikel hinzufügen','Gemeinsamen Artikel hinzufügen']) {
    await press(action);
    expect(screen.getAllByLabelText('Artikel')).toHaveLength(1);
    await press('Abbrechen');
  }
  await press('Für Lisa');
  await fill('Artikel suchen',' OLIV ');
  await press('Marktoliven · 2 Glas · Anteile');
  expect(screen.queryByLabelText('Marktoliven für Alex · 1 Glas offen')).toBeNull();
  await press('Marktoliven · 2 Glas · Anteile');
  expect(screen.getByLabelText('Marktoliven für Alex · 1 Glas offen')).toBeVisible();
  expect(screen.queryByLabelText('Marktoliven für Lisa erhöhen')).toBeNull();
  await fireEvent.press(screen.getByRole('checkbox'));
  expect(screen.queryByRole('button',{name:'Menge speichern'})).toBeNull();
  await waitFor(()=>expect(applyShoppingCard).toHaveBeenCalledWith('home',expect.objectContaining({
    expected:[{itemId:'a',quantity:1},{itemId:'l',quantity:1}]
  })));
  await press('Für alle');
  expect(screen.getByText('Keine passenden Artikel.')).toBeVisible();
  await fill('Artikel suchen','');
  expect(screen.getByLabelText('Milch · 1 Liter · Anteile')).toBeVisible();
});

test('#95 · bei zwei Brotkarten nur den zweiten eigenen Anteil verringern', async () => {
  const positions = ['eins','zwei'].map(id => ({
    id,name:'Brot',quantity:2,unit:'Stück',
    shares:[{id:id+'-ich',name:'Brot',recipient:'SELF' as const,membershipId:'me',ownerName:'Alex',quantity:2,unit:'Stück'}]
  }));
  const model = {setOwnOpenQuantity:jest.fn()} as unknown as CommunityModel;
  const refresh = jest.fn();
  await render(<ShoppingPositions model={model} home="h" admin={false} positions={positions} refresh={refresh} />);
  await fireEvent.press(screen.getAllByLabelText('Brot für Alex verringern')[1]);
  await waitFor(() => expect(refresh).toHaveBeenCalledTimes(1));
  expect(model.setOwnOpenQuantity).toHaveBeenCalledTimes(1);
  expect(model.setOwnOpenQuantity).toHaveBeenCalledWith('h','zwei-ich',1,undefined);
});

test('#103 · bei großer Schrift hat der Listentitel über der Aktion eine eigene Zeile',async()=>{
  jest.spyOn(Dimensions,'get').mockReturnValue({width:320,height:560,scale:2,fontScale:1.5});
  await render(<ShoppingPositions model={{} as CommunityModel} home="h" title="Testmarkt"
    admin positions={[]} refresh={jest.fn()} add={jest.fn()} />);
  expect(screen.getByText('Testmarkt').parent).toHaveStyle({width:'100%'});
  expect(screen.getByRole('button',{name:'Artikel hinzufügen'})).toBeEnabled();
});
