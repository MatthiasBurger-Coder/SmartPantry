import { act, fireEvent, render, screen } from '@testing-library/react-native';
import { AppState, BackHandler } from 'react-native';
import { Account } from './Account';
import * as shoppingCache from './ShoppingCache';

jest.mock('expo-network', () => ({ addNetworkStateListener: () => ({ remove: jest.fn() }) }));
jest.mock('expo-crypto', () => ({ randomUUID: () => 'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa' }));
jest.mock('expo-secure-store', () => ({
  getItemAsync: async (key: string) => mockStorage.get(key) ?? null,
  setItemAsync: async (key: string, value: string) => mockStorage.set(key, value),
  deleteItemAsync: async (key: string) => mockStorage.delete(key)
}));

const mockStorage = new Map<string, string>();
const alex = { id: 'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa', displayName: 'Alex' };
const empty = { displayName: 'Alex', email: 'alex@example.invalid', firstName: null,
  lastName: null, phoneNumber: null, address: null };
const address = { street: 'Testweg', houseNumber: '12a', addressAddition: 'Hof',
  postalCode: '01067', city: 'Dresden', countryCode: 'DE' };
const complete = { ...empty, address, phoneNumber: '+49351123456' };
const json = (body: object, status = 200) => new Response(JSON.stringify(body), { status });
const press = async (name: string) => fireEvent.press(await screen.findByRole('button', { name }));
const fill = async (name: string, value: string) => fireEvent.changeText(screen.getByLabelText(name), value);

async function overview() {
  mockStorage.clear();
  mockStorage.set('sp-token', 'test-session');
  const request = jest.fn().mockResolvedValueOnce(json(alex));
  await render(<Account request={request} diagnose={jest.fn()} />);
  expect(await screen.findByText('Guten Morgen, Alex!')).toBeVisible();
  return request;
}

async function selectMilk() {
  await fireEvent.press(screen.getByRole('checkbox', { name: /Milch/ }));
  expect(screen.getByRole('checkbox', { name: /Milch/ })).toBeChecked();
}

async function open(profile: object | Promise<Response> = empty, selectItem = false) {
  const request = await overview();
  if (selectItem) await selectMilk();
  request.mockReturnValueOnce(profile instanceof Promise ? profile : Promise.resolve(json(profile)));
  await press('Benutzerkonto');
  expect(screen.getByText('Alex')).toBeVisible();
  expect(screen.getByRole('button', { name: 'Abmelden' })).toBeEnabled();
  await press('Mein Profil');
  expect(request).toHaveBeenLastCalledWith('/api/v1/me/profile', expect.objectContaining({
    method: 'GET', credentials: 'omit', headers: expect.objectContaining({ Authorization: 'Bearer test-session' })
  }));
  return request;
}

afterEach(() => jest.restoreAllMocks());

test.each(['gültig','andere Anmeldung','fremde Mitgliedschaft','abgelaufen','Abmeldung offen'])(
  'Kaltstart öffnet nur die lokale Einkaufsliste der gültigen Geräteanmeldung · %s', async fixture => {
    mockStorage.clear();
    const until = Date.now() + (fixture === 'abgelaufen' ? -1000 : 60000);
    mockStorage.set('sp-token', JSON.stringify({token:'test-session',owner:alex.id,context:'Anmeldung A',until}));
    mockStorage.set('sp-shopping-scope', JSON.stringify({owner:alex.id,home:'haushalt',membership:'aktuell',
      context:fixture === 'andere Anmeldung' ? 'Anmeldung B' : 'Anmeldung A',until}));
    if (fixture === 'Abmeldung offen') mockStorage.set('sp-logout','1');
    const item = {id:'glas',name:'Testoliven',quantity:1,unit:'Glas',recipient:'SELF' as const,ownerName:'Alex'};
    const read = jest.fn(async () => ({owner:alex.id,home:'haushalt',name:'Testwohnung',
      membership:fixture === 'fremde Mitgliedschaft' ? 'alt' : 'aktuell',positions:[{...item,shares:[item]}],
      changes:[],available:[item],trip:{id:'local-einkauf',version:0,mine:true,status:'OPEN' as const,items:[],shopperName:'Ich'}}));
    jest.spyOn(shoppingCache,'cartStorage').mockReturnValue({read,write:jest.fn(),hasPending:async()=>false});
    const req = jest.fn().mockRejectedValue(Error('Offline'));
    await render(<Account request={req} diagnose={jest.fn()} />);
    if (fixture === 'gültig') {
      expect(await screen.findByText('Testoliven für Alex · offen: 1 Glas · im eigenen Korb: 0')).toBeVisible();
      expect(screen.queryByRole('button',{name:'Mein Profil'})).toBeNull();
      expect(screen.queryByRole('button',{name:'Benutzerkonto'})).toBeNull();
      await press('Haken ändern · Testoliven für Alex');
      expect(screen.getByLabelText('Menge im Korb')).toBeVisible();
    } else {
      if (fixture === 'Abmeldung offen') await screen.findByText('Abmeldung ausstehend');
      else await screen.findByRole('button',{name:'Anmelden'});
      expect(screen.queryByText('Testwohnung')).toBeNull();
      expect(screen.queryByText(/Testoliven/)).toBeNull();
      if (fixture !== 'fremde Mitgliedschaft') expect(read).not.toHaveBeenCalled();
    }
    expect(req.mock.calls.every(([path])=>path==='/api/v1/session')).toBe(true);
});

test.each(['passend', 'anderes Konto', 'Frist abgelaufen', 'Altbestand'])(
  'Offline-Kaltstart zeigt ausschließlich eine allgemeine Wartemeldung bei passender sicherer Sitzung · %s', async fixture => {
    mockStorage.clear();
    mockStorage.set('sp-token', fixture === 'Altbestand' ? 'test-session' : JSON.stringify({
      token: 'test-session', owner: alex.id, until: Date.now() + (fixture === 'Frist abgelaufen' ? -1000 : 60000)
    }));
    const read = jest.fn().mockRejectedValue(Error('Keine Inhaltsabfrage ohne Sitzungsprüfung'));
    const hasPending = jest.fn(async (owner: string) => owner === alex.id && fixture !== 'anderes Konto');
    let checked!: () => void;
    const queried = new Promise<void>(resolve => { checked = resolve; });
    jest.spyOn(shoppingCache, 'cartStorage').mockReturnValue({ read, write: jest.fn(), hasPending: async owner => {
      try { return await hasPending(owner); } finally { checked(); }
    } });
    await render(<Account request={jest.fn().mockRejectedValue(Error('offline'))} diagnose={jest.fn()} />);
    await screen.findByText('Sitzung nicht geprüft. Verbindung prüfen.');
    if (fixture === 'passend' || fixture === 'anderes Konto') await act(() => queried);
    if (fixture === 'passend') expect(await screen.findByText(/warten Einkaufsänderungen auf den Abgleich/)).toBeVisible();
    else expect(screen.queryByText(/warten Einkaufsänderungen auf den Abgleich/)).toBeNull();
    expect(screen.queryByText('Alex')).toBeNull();
    expect(read).not.toHaveBeenCalled();
  });

test('Bei Rückkehr ohne Netz bleibt der Entwurf verborgen', async () => {
  const listener = jest.spyOn(AppState, 'addEventListener').mockClear();
  const request = await open();
  await fill('Vorname', 'Entwurf');
  const change = listener.mock.calls.find(([type]) => type === 'change')![1] as (state: string) => void;
  await act(async () => change('background'));
  expect(screen.queryByDisplayValue('Entwurf')).toBeNull();
  request.mockRejectedValueOnce(Error());
  await act(async () => change('active'));
  expect(await screen.findByRole('button', { name: 'Anmelden' })).toBeVisible();
  expect(screen.queryByDisplayValue('Entwurf')).toBeNull();
});

function observeBack() {
  const back = jest.spyOn(BackHandler, 'addEventListener');
  return () => act(() => {
    expect(back.mock.calls.at(-1)![1]({ type: 'hardwareBackPress', timeStamp: Date.now() })).toBe(true);
  });
}

test('P55-1 · Abbrechen und Android-Zurück verwerfen den Entwurf ohne PATCH', async () => {
  const goBack = observeBack();
  const request = await open();
  expect(screen.getByText(/alex@example.invalid/)).toBeVisible();
  expect(screen.queryByDisplayValue(empty.email)).toBeNull();
  await fill('Anzeigename', 'Entwurf');
  await press('Abbrechen');
  expect(screen.queryByDisplayValue('Entwurf')).toBeNull();
  request.mockResolvedValueOnce(json(empty));
  await press('Benutzerkonto');
  await press('Mein Profil');
  expect(screen.getByLabelText('Anzeigename')).toHaveDisplayValue('Alex');
  await fill('Vorname', 'Privat');
  await goBack();
  expect(screen.getByText('Guten Morgen, Alex!')).toBeVisible();
  expect(screen.queryByDisplayValue('Privat')).toBeNull();
  expect(request).toHaveBeenCalledTimes(3);
});

test('P55-2 · Eine Teilanschrift blockiert den Versand, die vollständige bleibt Text', async () => {
  const request = await open();
  await fill('Anzeigename', 'Alex Neu');
  await fill('Telefonnummer', complete.phoneNumber);
  await fill('Straße', address.street);
  await fill('Hausnummer', address.houseNumber);
  await fill('Postleitzahl', address.postalCode);
  await fill('Adresszusatz', address.addressAddition);
  await fill('Ländercode', address.countryCode);
  await press('Speichern');
  expect(request).toHaveBeenCalledTimes(2);
  expect(screen.getByLabelText('Ort').props.accessibilityHint).toMatch(/Ort/);
  await fill('Ort', address.city);
  request.mockResolvedValueOnce(json({ ...complete, displayName: 'Alex bestätigt' }));
  await press('Speichern');
  expect(request.mock.calls[2][1].method).toBe('PATCH');
  expect(JSON.parse(request.mock.calls[2][1].body)).toEqual({
    displayName: 'Alex Neu', address, phoneNumber: complete.phoneNumber
  });
  expect(await screen.findByText('Guten Morgen, Alex bestätigt!')).toBeVisible();
  expect(screen.getByText('Familie Alex (3 Mitglieder)')).toBeVisible();
  await press('Benutzerkonto');
  expect(screen.getByText('Alex bestätigt')).toBeVisible();
});

test('P55-2 · Telefon und Anschrift separat löschen', async () => {
  const request = await open(complete);
  expect(screen.getByLabelText('Adresszusatz')).toHaveDisplayValue('Hof');
  await fill('Telefonnummer', '');
  const withoutPhone = { ...complete, phoneNumber: null };
  request.mockResolvedValueOnce(json(withoutPhone)).mockResolvedValueOnce(json(withoutPhone))
    .mockResolvedValueOnce(json(empty));
  await press('Speichern');
  expect(JSON.parse(request.mock.calls[2][1].body)).toEqual({ phoneNumber: null });
  await press('Benutzerkonto');
  await press('Mein Profil');
  expect(screen.getByLabelText('Postleitzahl')).toHaveDisplayValue('01067');
  await press('Anschrift entfernen');
  expect(screen.getByLabelText('Adresszusatz')).toHaveDisplayValue('');
  await press('Speichern');
  expect(JSON.parse(request.mock.calls[4][1].body)).toEqual({ address: null });
});

test('P55-3 · Serverfehler am Feld ansagen, bei Verbindungsabbruch nur neu laden', async () => {
  const request = await open(complete);
  await fill('Ort', 'Testort');
  request.mockResolvedValueOnce(json({ code: 'INVALID', fields: ['address.city'] }, 400))
    .mockRejectedValueOnce(new Error('offline')).mockResolvedValueOnce(json(complete));
  await press('Speichern');
  const error = screen.getByLabelText('Ort').props.accessibilityHint;
  expect(error).toMatch(/Ort/);
  expect(screen.getByText(error)).toHaveProp('accessibilityLiveRegion', 'assertive');
  await fill('Ort', 'Anderer Ort');
  await press('Speichern');
  expect(screen.queryByRole('button', { name: 'Speichern' })).toBeNull();
  await press('Neu laden');
  expect(screen.getByLabelText('Ort')).toHaveDisplayValue('Dresden');
  expect(request.mock.calls.map(([, options]) => options.method)).toEqual(['GET', 'GET', 'PATCH', 'PATCH', 'GET']);
});

test('P55-3 · 401 entfernt Profil, Entwurf und Sitzung', async () => {
  const request = await open(complete);
  await fill('Vorname', 'Entwurf');
  request.mockResolvedValueOnce(new Response(null, { status: 401 }));
  await press('Speichern');
  expect(await screen.findByRole('button', { name: 'Anmelden' })).toBeVisible();
  expect(screen.queryByDisplayValue('Entwurf')).toBeNull();
  expect(screen.queryByDisplayValue(address.street)).toBeNull();
  expect(mockStorage.has('sp-token')).toBe(false);
});

test.each(['GET', 'PATCH'])('P55-3 · Verspätetes %s nach Abmeldung und Kontowechsel ignorieren', async method => {
  const late = Promise.withResolvers<Response>();
  const request = await open(method === 'GET' ? late.promise : complete, true);
  if (method === 'PATCH') {
    await fill('Vorname', 'Entwurf');
    request.mockReturnValueOnce(late.promise);
    await press('Speichern');
  }
  request.mockResolvedValueOnce(new Response(null, { status: 204 }))
    .mockResolvedValueOnce(json({ id: 'bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb', displayName: 'Bea', token: 'new-session' }));
  await press('Abmelden');
  await fill('E-Mail-Adresse', 'bea@example.invalid');
  await fill('Passwort', 'synthetisches Passwort');
  await press('Anmelden');
  await act(() => late.resolve(json(complete)));
  expect(screen.getByText('Guten Morgen, Bea!')).toBeVisible();
  expect(screen.getByRole('checkbox', { name: /Milch/ })).not.toBeChecked();
  await press('Benutzerkonto');
  expect(screen.getByText('Bea')).toBeVisible();
  expect(screen.queryByText('Alex')).toBeNull();
  expect(screen.queryByDisplayValue('Entwurf')).toBeNull();
  expect(screen.queryByDisplayValue(address.street)).toBeNull();
});

test('A2 · Android-Zurück schützt laufendes Speichern und verwirft danach nur den neuen Entwurf', async () => {
  const goBack = observeBack();
  const request = await open();
  const saved = { ...empty, displayName: 'Sam' };
  const pending = Promise.withResolvers<Response>();
  request.mockReturnValueOnce(pending.promise).mockResolvedValueOnce(json(saved));
  await fill('Anzeigename', 'Sam');
  await press('Speichern');
  await goBack();
  expect(screen.getByText('Profil wird gespeichert …')).toBeVisible();
  await act(() => pending.resolve(json(saved)));
  expect(screen.getByText('Guten Morgen, Sam!')).toBeVisible();
  await press('Benutzerkonto');
  expect(screen.getByText('Sam')).toBeVisible();
  await press('Mein Profil');
  await fill('Anzeigename', 'Kim');
  await goBack();
  expect(screen.getByText('Guten Morgen, Sam!')).toBeVisible();
  await press('Benutzerkonto');
  expect(screen.getByText('Sam')).toBeVisible();
  expect(request.mock.calls.map(([, options]) => options.method)).toEqual(['GET', 'GET', 'PATCH', 'GET']);
});

test('C3 · Neustart stellt Sam aus der Sitzung wieder her und löscht die Demoauswahl', async () => {
  const request = await open();
  const saved = { ...empty, displayName: 'Sam' };
  request.mockResolvedValueOnce(json(saved))
    .mockResolvedValueOnce(json({ ...alex, displayName: 'Sam' }))
    .mockResolvedValueOnce(json(saved));
  await fill('Anzeigename', 'Sam');
  await press('Speichern');
  await selectMilk();
  await screen.unmount();
  await render(<Account request={request} diagnose={jest.fn()} />);
  expect(await screen.findByText('Guten Morgen, Sam!')).toBeVisible();
  expect(screen.getAllByRole('checkbox')).toHaveLength(4);
  for (const box of screen.getAllByRole('checkbox')) expect(box).not.toBeChecked();
  await press('Benutzerkonto');
  expect(screen.getByText('Sam')).toBeVisible();
  await press('Mein Profil');
  expect(await screen.findByDisplayValue('Sam')).toBeVisible();
  expect(request.mock.calls.map(([, options]) => options.method)).toEqual(['GET', 'GET', 'PATCH', 'GET', 'GET']);
  expect(request).toHaveBeenLastCalledWith('/api/v1/me/profile', expect.objectContaining({
    headers: expect.objectContaining({ Authorization: 'Bearer test-session' })
  }));
});

test('A3 · Ausstehende Abmeldung sperrt das Konto bis zur Wiederholung', async () => {
  const request = await overview();
  await selectMilk();
  await press('Benutzerkonto');
  request.mockRejectedValueOnce(Error('offline')).mockResolvedValueOnce(new Response(null, { status: 204 }));
  await press('Abmelden');
  expect(screen.getByText('Abmeldung ausstehend')).toBeVisible();
  expect(screen.queryByText(/Alex/)).toBeNull();
  expect(screen.queryByRole('checkbox')).toBeNull();
  expect(screen.queryByText('Mein Profil')).toBeNull();
  expect(mockStorage.get('sp-logout')).toBe('1');
  await press('Abmeldung wiederholen');
  expect(await screen.findByRole('button', { name: 'Anmelden' })).toBeVisible();
  expect(mockStorage.size).toBe(0);
  expect(request.mock.calls.map(([, options]) => options.method)).toEqual(['GET', 'DELETE', 'DELETE']);
});

test('A3 · Abgelaufene Sitzung nach dem Hintergrund zeigt weder Menü noch Übersicht', async () => {
  const listener = jest.spyOn(AppState, 'addEventListener').mockClear();
  const request = await overview();
  const change = listener.mock.calls.find(([type]) => type === 'change')![1] as (state: string) => void;
  await press('Benutzerkonto');
  await act(async () => change('background'));
  expect(screen.queryByText(/Alex/)).toBeNull();
  expect(screen.queryByText('Mein Profil')).toBeNull();
  request.mockResolvedValueOnce(new Response(null, { status: 401 }));
  await act(async () => change('active'));
  expect(await screen.findByRole('button', { name: 'Anmelden' })).toBeVisible();
  expect(screen.queryByText(/Alex/)).toBeNull();
  expect(mockStorage.has('sp-token')).toBe(false);
});
