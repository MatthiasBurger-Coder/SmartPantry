import { expect, test, vi } from 'vitest';
import { createAccount } from './index.js';

function setup(android = true) {
  const values = new Map<string,string>();
  const request = vi.fn();
  const storage = {
    async get(key: string) { return values.get(key) ?? null; },
    async set(key: string, value: string) { values.set(key, value); },
    async remove(key: string) { values.delete(key); }
  };
  const make = () => createAccount({ request, storage, android, uuid: () => crypto.randomUUID() });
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

test('Schlüssel gilt bis ausschließlich 24 Stunden', async () => {
  vi.useFakeTimers();
  try {
    const { model, request } = setup();
    request.mockResolvedValueOnce(Response.json({version:'A',text:'Test'})).mockRejectedValue(Error());
    await model.act('register');
    model.edit('displayName','Test');
    model.edit('email','test@example.invalid');
    model.edit('password',crypto.randomUUID());
    model.edit('consent',true);
    for (const millis of [0,86399999,86400000]) {
      vi.setSystemTime(new Date(millis));
      await model.act('submit');
    }
    const keys = request.mock.calls.slice(1).map(([,init]) => init.headers['Idempotency-Key']);
    expect(keys).toHaveLength(3);
    expect(keys[0]).toBeTruthy();
    expect(keys[1]).toBe(keys[0]);
    expect(keys[2]).not.toBe(keys[0]);
  } finally { vi.useRealTimers(); }
});

test.each([400,413,415,422,503])('Registrierungsfehler %i gewährt keinen Zugriff', async status => {
  const { model, request } = setup();
  request.mockResolvedValueOnce(Response.json({version:'A',text:'Test'}))
    .mockResolvedValueOnce(new Response(null,{status}));
  await model.act('register');
  model.edit('displayName','Test');
  model.edit('email','test@example.invalid');
  model.edit('password',crypto.randomUUID());
  model.edit('consent',true);
  await model.act('submit');
  expect(model.snapshot()).toMatchObject({screen:'register',busy:false,name:''});
  expect(model.snapshot().message).toContain('fehlgeschlagen');
});

test('Retry-After sperrt die Bestätigung, eine Ablehnung lässt manuelle Korrektur zu', async () => {
  vi.useFakeTimers();
  try {
    const { model, request } = setup();
    await model.act('verify');
    model.edit('email','test@example.invalid');
    model.edit('code','00000001');
    request.mockResolvedValueOnce(new Response(null,{status:429,headers:{'Retry-After':'12'}}))
      .mockResolvedValueOnce(new Response(null,{status:422}))
      .mockResolvedValueOnce(new Response(null,{status:400}));
    await model.act('submit');
    await vi.advanceTimersByTimeAsync(11999);
    await model.act('submit');
    expect(request).toHaveBeenCalledTimes(1);
    await vi.advanceTimersByTimeAsync(1);
    await model.act('submit');
    expect(model.snapshot().message).toContain('ungültig');
    await model.act('resend');
    expect(model.snapshot().message).toContain('Adresse');
    expect(model.snapshot().code).toBe('');
  } finally { vi.useRealTimers(); }
});

test('Eine ausstehende oder ausgefallene Sitzungsprüfung zeigt keine Identität', async () => {
  const { model, values, request } = setup();
  values.set('sp-token',crypto.randomUUID());
  let fail: () => void = () => {};
  request.mockImplementationOnce(() => new Promise((_,reject) => { fail = reject; }));
  const restoring = model.act('start');
  await vi.waitFor(() => expect(request).toHaveBeenCalledTimes(1));
  expect(model.snapshot()).toMatchObject({screen:'checking',name:''});
  fail();
  await restoring;
  expect(model.snapshot()).toMatchObject({screen:'login',name:''});
  expect(request).toHaveBeenCalledTimes(1);
});

test('Anmeldefehler 401, 429 und Verbindungsfehler senden keine Passwörter erneut', async () => {
  for (const status of [401,429,0]) {
    const { model, request } = setup();
    await model.act('start');
    model.edit('email','test@example.invalid');
    model.edit('password',crypto.randomUUID());
    if (status) request.mockResolvedValueOnce(new Response(null,{status}));
    else request.mockRejectedValueOnce(Error());
    await model.act('submit');
    expect(model.snapshot()).toMatchObject({screen:'login',password:'',name:''});
    expect(request).toHaveBeenCalledTimes(1);
  }
});

test('#98 · Identitätsvergleich ersetzt keine Zugriffskontrolle und folgt der bestätigten Sitzung', async () => {
  const { model, request } = setup();
  const id = crypto.randomUUID();
  await model.act('start');
  model.edit('email','alex@example.invalid');
  model.edit('password',crypto.randomUUID());
  request.mockResolvedValueOnce(Response.json({id,displayName:'Alex',token:crypto.randomUUID()}));
  await model.act('submit');
  expect(model.isCurrentAccount(id)).toBe(true);
  await model.act('background');
  expect(() => model.activeAccountId()).toThrow();
  request.mockResolvedValueOnce(new Response(null,{status:401}));
  await model.act('foreground');
  expect(model.isCurrentAccount(id)).toBe(false);
  expect(model.snapshot().screen).toBe('login');
});

test('#98 · nur ein unterbrochener Profilabruf wird beim gleichen Konto neu gestartet', async () => {
  const { model, request } = setup(false);
  const user = {id:crypto.randomUUID(),displayName:'Alex'};
  const profile = {...user,email:'alex@example.invalid'};
  const late = Promise.withResolvers<Response>();
  request.mockResolvedValueOnce(Response.json(user)).mockReturnValueOnce(late.promise);
  await model.act('start');
  expect(model.snapshot()).toMatchObject({screen:'account',message:'',busy:false});
  const first = model.act('profile');
  await model.act('background');
  request.mockResolvedValueOnce(Response.json(user)).mockResolvedValueOnce(Response.json(profile));
  await model.act('foreground');
  expect(request.mock.calls.map(([url,options]) => [url,options.method])).toEqual([
    ['/api/v1/session','GET'],['/api/v1/me/profile','GET'],
    ['/api/v1/session','GET'],['/api/v1/me/profile','GET']
  ]);
  late.resolve(Response.json({...profile,displayName:'Veraltet'}));
  await first;
  expect(model.snapshot()).toMatchObject({screen:'profile',profile:{displayName:'Alex'}});
  await model.act('background');
  request.mockResolvedValueOnce(Response.json(user));
  await model.act('foreground');
  expect(request).toHaveBeenCalledTimes(5);
  expect(model.snapshot()).toMatchObject({screen:'profile',profile:{displayName:'Alex'}});
  model.dispose();
});

test('Die automatische Übersicht verlängert die Sitzung nicht', async () => {
  vi.useFakeTimers();
  const { model, request } = setup(false);
  try {
    const headers = { 'X-Session-Remaining-Ms': '15000' };
    request.mockResolvedValueOnce(Response.json({ id: crypto.randomUUID(), displayName: 'Alex' }, { headers }))
      .mockResolvedValueOnce(Response.json({ notifications: 0 }, { headers }));
    await model.act('start');
    await vi.advanceTimersByTimeAsync(10000);
    await model.getOverview();
    expect(model.snapshot().screen).toBe('account');
    await vi.advanceTimersByTimeAsync(5000);
    expect(model.snapshot().screen).toBe('login');
  } finally {
    model.dispose();
    vi.useRealTimers();
  }
});
