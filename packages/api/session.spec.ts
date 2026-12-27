import { afterEach, expect, test, vi } from 'vitest';
import { createAccount } from './index.js';

const alex = { id: 'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa', displayName: 'Alex' };
const profile = { ...alex, email: 'alex@example.invalid' };
const ok = (body: object, ms = 1800000) => Response.json(body, {
  headers: { 'X-Session-Remaining-Ms': String(ms) }
});

async function open(android = false) {
  vi.useFakeTimers();
  const request = vi.fn().mockResolvedValueOnce(ok(alex)).mockResolvedValueOnce(ok(profile));
  const storage = { get: async (key: string) => key === 'sp-token' ? 'test' : null,
    set: vi.fn(), remove: vi.fn() };
  const model = createAccount({ request, storage, android, uuid: crypto.randomUUID });
  await model.act('start');
  await model.act('profile');
  model.editProfile('firstName', 'Entwurf');
  return { ...model, request };
}
afterEach(() => vi.useRealTimers());

test.each([false, true])('AUTHUI-3 · exakte Leerlaufgrenze ohne Polling, Android=%s', async android => {
  const { snapshot, act, request } = await open(android);
  vi.advanceTimersByTime(1799999);
  expect(snapshot().profile?.firstName).toBe('Entwurf');
  vi.advanceTimersByTime(1);
  await act('cancelProfile');
  expect(snapshot()).toMatchObject({ screen: 'login', name: '', profile: null, email: '', busy: false });
  expect(request).toHaveBeenCalledTimes(2);
});

test('Nur erfolgreiche Nutzung erneuert die Frist, die absolute Grenze bleibt wirksam', async () => {
  const { snapshot, act, request } = await open();
  vi.advanceTimersByTime(1799000);
  request.mockResolvedValueOnce(ok(profile, 48000));
  await act('saveProfile');
  vi.advanceTimersByTime(47999);
  expect(snapshot().name).toBe('Alex');
  vi.advanceTimersByTime(1);
  expect(snapshot().screen).toBe('login');
});

test('Ein Feldfehler verlängert die Sitzung nicht', async () => {
  const { snapshot, act, request } = await open();
  vi.advanceTimersByTime(1799999);
  request.mockResolvedValueOnce(Response.json({ fields: ['firstName'] }, { status: 400 }));
  await act('saveProfile');
  vi.advanceTimersByTime(1);
  expect(snapshot().screen).toBe('login');
});

test('Verspätetes PATCH nach Ablauf stellt keine Daten wieder her', async () => {
  const { snapshot, act, request } = await open(true);
  const late = Promise.withResolvers<Response>();
  vi.advanceTimersByTime(1799900);
  request.mockReturnValueOnce(late.promise);
  const saving = act('saveProfile');
  await vi.advanceTimersByTimeAsync(100);
  late.resolve(ok(profile));
  await saving;
  expect(snapshot()).toMatchObject({ screen: 'login', profile: null, name: '' });
});

test('Rückkehr prüft erst das Konto, nur dieselbe Identität erhält den Entwurf', async () => {
  const { act, snapshot, request } = await open();
  for (const user of [alex, { id: crypto.randomUUID(), displayName: 'Bea' }]) {
    await act('background');
    request.mockResolvedValueOnce(ok(user));
    const resume = act('foreground');
    expect(snapshot()).toMatchObject({ screen: 'checking', profile: null, name: '' });
    await resume;
    expect(snapshot().name).toBe(user.displayName);
    if (user === alex) expect(snapshot().profile?.firstName).toBe('Entwurf');
    else expect(snapshot().profile).toBeNull();
  }
});

test('Angehaltene Timer umgehen die Frist beim Aufwecken nicht', async () => {
  const { act, snapshot, request } = await open(true);
  await act('background');
  vi.setSystemTime(Date.now() + 1800000);
  await act('foreground');
  expect(snapshot()).toMatchObject({ screen: 'login', profile: null, name: '' });
  expect(request).toHaveBeenCalledTimes(2);
});
