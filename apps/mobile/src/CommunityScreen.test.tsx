import { act, fireEvent, render, screen } from '@testing-library/react-native';
import { BackHandler } from 'react-native';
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
  const request = jest.fn().mockResolvedValueOnce(json({
    id: 'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa', displayName: 'Alex'
  }));
  await render(<Account request={request} diagnose={jest.fn()} />);
  expect(await screen.findByRole('header', { name: 'Guten Morgen, Alex!' })).toBeVisible();
  return request;
}

afterEach(() => jest.restoreAllMocks());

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
  expect(request).toHaveBeenLastCalledWith('/api/v1/me/household', expect.objectContaining({
    method: 'POST', body: JSON.stringify({ name: 'Zuhause' }),
    headers: expect.objectContaining({ Authorization: 'Bearer test-session', 'Idempotency-Key': expect.any(String) })
  }));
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
