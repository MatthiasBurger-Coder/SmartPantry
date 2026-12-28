import { act, fireEvent, render, screen, waitFor } from '@testing-library/react-native';
import { BackHandler, Linking, Share } from 'react-native';
import { Account } from './Account';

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
  await render(<Account request={request} diagnose={jest.fn()} />);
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
  request.mockResolvedValueOnce(json(home)).mockResolvedValueOnce(json([own]));
  await press('Gemeinschaftsliste öffnen');
  await screen.findByText('Milch · 1 Liter');
  expect(screen.queryByText('Nur privat')).toBeNull();
  await fill('Artikel', 'Wasser');
  await fireEvent.press(screen.getByRole('checkbox', {name: /Für alle/}));
  request.mockResolvedValueOnce(json({id:'water',name:'Wasser',quantity:1,unit:'Stück',recipient:'ALL',ownerName:null}, 201));
  await press('Gemeinsam hinzufügen');
  await screen.findByText('Wasser · 1 Stück');
  expect(JSON.parse(request.mock.lastCall[1].body).recipient).toBe('ALL');
  await press('Zurück auf meine private Liste');
  request.mockResolvedValueOnce(empty()).mockResolvedValueOnce(json(home)).mockResolvedValueOnce(json([]));
  await press('Bestätigen');
  await screen.findByText('Die gemeinsame Liste ist leer.');
  expect(request.mock.calls.some(([url, opts]) => url.endsWith('/milk/sharing') && opts.method === 'DELETE')).toBe(true);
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
  request.mockResolvedValueOnce(json(home)).mockResolvedValueOnce(json([glass]));
  await press('Gemeinschaftsliste öffnen');
  await screen.findByText('Oliven · 1 Glas');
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
  request.mockResolvedValueOnce(json(own, 201));
  await press('Gemeinsam hinzufügen');
  await screen.findByText('Artikel gespeichert.');
  expect(JSON.parse(request.mock.lastCall[1].body)).toMatchObject({placement: 'COMBINE', positionId: 'position'});
  request.mockResolvedValueOnce(json([{...position, quantity: 2, shares: [glass, own]}]));
  await press('Positionen und Anteile zeigen');
  request.mockResolvedValueOnce(json([]));
  await press('Oliven · 2 Glas · Anteile');
  await screen.findByText('Lisa · 1 Glas offen');
  await screen.findByText('Alex · 1 Glas offen');
  await press('Eigene offene Menge ändern');
  await fill('Meine offene Menge', '0');
  request.mockResolvedValueOnce(empty()).mockResolvedValueOnce(json(home)).mockResolvedValueOnce(json([glass]));
  await press('Änderung speichern');
  await screen.findByText('Oliven · 1 Glas');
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

test('Auflösung zeigt betroffene Mengen und sperrt die Bestätigung bei laufenden Haken', async () => {
  const request = await overview();
  const home = { id: 'hh', name: 'Zuhause', role: 'ADMIN' };
  const members = { ...home, membershipId: 'aa', personalName: null, members: [] };
  const preview = { ...home, version: 'stand', memberCount: 2, personalItemCount: 2, commonItemCount: 1, reservationCount: 1 };
  request.mockResolvedValueOnce(json(home)).mockResolvedValueOnce(json(members)).mockResolvedValueOnce(json([]));
  await press('Gemeinschaften');
  request.mockResolvedValueOnce(json(preview));
  await press('Haushalt auflösen');
  await screen.findByText(/Noch abgehakte Mengen: 1/);
  expect(screen.queryByRole('button', { name: 'Auflösung bestätigen' })).toBeNull();
  await press('Auflösung abbrechen');
  request.mockResolvedValueOnce(json({ ...preview, reservationCount: 0 }));
  await press('Haushalt auflösen');
  expect(request.mock.calls.some(([, options]) => options.method === 'POST')).toBe(false);
  request.mockResolvedValueOnce(empty()).mockResolvedValueOnce(empty());
  await press('Auflösung bestätigen');
  await screen.findByText('Du gehörst noch keinem Haushalt an.');
  expect(request.mock.calls.find(([, options]) => options.method === 'POST')?.[1].body)
    .toBe(JSON.stringify({ id: home.id, version: preview.version, confirm: true }));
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
