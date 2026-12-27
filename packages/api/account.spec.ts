import { expect, test, vi } from 'vitest';
import { createAccount } from './index.js';

function setup() {
  const values = new Map<string,string>();
  const request = vi.fn();
  const storage = {
    async get(key: string) { return values.get(key) ?? null; },
    async set(key: string, value: string) { values.set(key, value); },
    async remove(key: string) { values.delete(key); }
  };
  const make = () => createAccount({ request, storage, android: true, uuid: () => crypto.randomUUID() });
  return { request, values, make, model: make() };
}

test('Registrierung sperrt Doppeltippen, ändert Schlüssel nach Korrektur und verwirft veraltete Zustimmung', async () => {
  const { model, request, values } = setup();
  const { edit, act, snapshot } = model;
  request.mockResolvedValueOnce(Response.json({ version: 'A', text: 'Test' }));
  await act('register');
  await act('submit');
  expect(request).toHaveBeenCalledTimes(1);
  edit('email', 'one@example.invalid');
  edit('password', crypto.randomUUID());
  edit('displayName', 'Test');
  edit('consent', true);
  request.mockRejectedValueOnce(Error());
  await Promise.all([act('submit'), act('submit')]);
  request.mockResolvedValueOnce(Response.json({ code: 'IDEMPOTENCY_IN_PROGRESS' }, { status: 409 }));
  await act('submit');
  expect(request).toHaveBeenCalledTimes(3);
  edit('email', 'two@example.invalid');
  request.mockResolvedValueOnce(Response.json({ code: 'TERMS_CHANGED' }, { status: 409 }))
    .mockResolvedValueOnce(Response.json({ version: 'B', text: 'Neu' }));
  await act('submit');
  const keys = request.mock.calls.slice(1,4).map(([,init]) => init.headers['Idempotency-Key']);
  expect(keys[0]).toBe(keys[1]);
  expect(keys[2]).not.toBe(keys[1]);
  expect(snapshot()).toMatchObject({ consent: false, password: '', terms: { version: 'B' } });
  expect(values.size).toBe(0);
});

test('Unsichere Bestätigung wiederholt keinen POST und die Ersatzanforderung löscht den Code', async () => {
  const { model, request } = setup();
  await model.act('verify');
  model.edit('email','test@example.invalid');
  model.edit('code','01234567');
  request.mockRejectedValueOnce(Error());
  await model.act('submit');
  expect(model.snapshot().message).toContain('ungewiss');
  expect(request).toHaveBeenCalledTimes(1);
  request.mockResolvedValueOnce(new Response(null, {status:202}));
  await model.act('resend');
  await model.act('resend');
  expect(request).toHaveBeenCalledTimes(2);
  expect(model.snapshot().code).toBe('');
});

test('Offline-Abmeldung übersteht Neustart und verhindert eine Wiederherstellung', async () => {
  const { model, request, values, make } = setup();
  await model.act('start');
  model.edit('email','test@example.invalid');
  model.edit('password',crypto.randomUUID());
  request.mockResolvedValueOnce(Response.json({ id: crypto.randomUUID(), displayName: 'Test', token: crypto.randomUUID() }));
  await model.act('submit');
  expect(model.snapshot().name).toBe('Test');
  request.mockRejectedValueOnce(Error());
  await model.act('logout');
  expect(model.snapshot()).toMatchObject({ name: '', screen: 'pending' });
  request.mockResolvedValueOnce(new Response(null, {status:204}));
  const next = make();
  await next.act('start');
  expect(next.snapshot().screen).toBe('login');
  expect(request.mock.calls.map(([,init]) => init.method)).toEqual(['POST','DELETE','DELETE']);
  expect(values.size).toBe(0);
});
