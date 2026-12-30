import { test, expect } from 'vitest';
import SwaggerParser from '@apidevtools/swagger-parser';
import Ajv from 'ajv/dist/2020';
import formats from 'ajv-formats';
import keys from 'json-dup-key-validator';
import contract from '../../contracts/openapi.json';
import cases from '../../contracts/cases.json';

const validator = formats(new Ajv());
const api = await SwaggerParser.validate(structuredClone(contract));
const health = api.paths['/api/health'].get.responses;
const logs = api.paths['/api/telemetry/logs'].post;
const media = logs.requestBody.content['application/json'];
const validate = validator.compile(media.schema);

test('F06 · eine stellvertretende Erfassung benötigt ausschließlich beim Ziel Mitglied dessen Mitgliedschaft', () => {
  const create = api.paths['/api/v1/households/{householdId}/shopping-list/items'].post.requestBody.content['application/json'].schema;
  const base = {name:'Glas',quantity:1,unit:'Stück'};
  const membershipId = 'c0d83652-8adf-44db-8f02-d08055d78203';
  for (const recipient of ['SELF','ALL']) {
    expect(validator.validate(create,{...base,recipient})).toBe(true);
    expect(validator.validate(create,{...base,recipient,membershipId})).toBe(false);
  }
  expect(validator.validate(create,{...base,recipient:'MEMBER',membershipId})).toBe(true);
  expect(validator.validate(create,{...base,recipient:'MEMBER'})).toBe(false);
});

test('PRO-1 bis PRO-3 · beide Clients verwenden denselben Profilvertrag', async () => {
  const { get, patch } = api.paths['/api/v1/me/profile'];
  const input = patch.requestBody.content['application/json'];
  const output = get.responses[200].content['application/json'];
  expect(validator.validate(input.schema, input.example)).toBe(true);
  expect(validator.validate(output.schema, output.example)).toBe(true);
  expect(validator.validate(patch.responses[200].content['application/json'].schema, output.example)).toBe(true);
  for (const invalid of [{ email: null }, { id: 'foreign' }, { displayName: ' ' }, { phoneNumber: 'abc' },
    { address: { city: 'Bonn' } }, { address: { ...input.example.address, validatedByProvider: true } }])
    expect(validator.validate(input.schema, invalid)).toBe(false);
  expect(validator.validate(patch.responses[400].content['application/json'].schema,
    { code: 'INVALID', fields: ['address.city'] })).toBe(true);
});

test('Health verlangt UP und keine internen Details', () => {
  const { schema, example } = health[200].content['application/json'];
  expect(example).toEqual({ status: 'UP' });
  expect(validator.validate(schema, example)).toBe(true);
  for (const invalid of [{}, { status: 'DOWN' }, { ...example, components: {} }])
    expect(validator.validate(schema, invalid)).toBe(false);
});

test('ungültiger Verweis wird lokalisiert', async () => {
  const broken = structuredClone(contract);
  broken.paths['/api/health'].get.responses[200].content['application/json'].schema.$ref = '#/components/schemas/Missing';
  await expect(SwaggerParser.validate(broken)).rejects.toThrow(/Missing/);
});

for (const [source, example] of Object.entries(media.examples)) {
  test.each(cases)(source + ' – $name', fixture => {
    const event = { ...example.value.events[0], ...fixture.event };
    const events = Array(fixture.count ?? 1).fill(event);
    let raw = JSON.stringify({ ...example.value, events, ...fixture.root });
    if (fixture.duplicate) raw = raw.replace('{', '{"schemaVersion":1,');
    raw += ' '.repeat(fixture.padding ?? 0);
    const accepted = Buffer.byteLength(raw) <= 65536 && !keys.validate(raw) && validate(JSON.parse(raw));
    expect(accepted).toBe(fixture.valid === true);
  });
}

test('Antworten ohne Eingabedaten', () => {
  expect(logs.responses[204].content).toBeUndefined();
  const retry = logs.responses[429].headers['Retry-After'];
  expect(validator.validate(retry.schema, retry.example)).toBe(true);
  for (const status of [400, 413, 415, 429, 503]) {
    const { schema, example } = logs.responses[status].content['application/json'];
    expect(validator.validate(schema, example)).toBe(true);
    expect(validator.validate(schema, { ...example, input: 'synthetic' })).toBe(false);
  }
});

import { correlatedFetch } from './index.js';

test('pro Aufruf eine UUID, gültige Serverkennung hat Vorrang', async () => {
  const requested: string[] = [];
  const observed: string[] = [];
  const replacement = crypto.randomUUID();
  const header = 'X-Correlation-ID';
  const request = correlatedFetch(async (_, options) => {
    requested.push(new Headers(options?.headers).get(header)!);
    const echo = [undefined, 'invalid', replacement][requested.length - 1];
    return new Response(null, { headers: echo ? { [header]: echo } : {} });
  }, () => crypto.randomUUID(), id => observed.push(id));
  for (let i = 0; i < 3; i++) await request('/api/health');
  expect(new Set(requested).size).toBe(3);
  expect(observed).toEqual([requested[0], requested[1], replacement]);
});

import { clientEvent } from './producer';

test('der Erzeuger übernimmt keinen Fehlertext und ändert beim Bündeln keine Kennungen', () => {
  const error = new Error('synthetic-secret\r\nreceipt');
  const input = { error, message: error.message, ...media.examples.MOBILE.value.events[0] };
  const entry = clientEvent(input, validate);
  expect(clientEvent({ ...input, eventCode: error.message }, validate)).toBeUndefined();
  const batch = { schemaVersion: 1, events: [entry] };
  expect(validate(batch)).toBe(true);
  expect(batch).toEqual(media.examples.MOBILE.value);
  expect(JSON.stringify(batch)).not.toContain('synthetic');
});

import { registrationIntent, businessFetch, isBackendReady } from './index.js';
import { vi } from 'vitest';
import { createAccount } from './account.js';

test.each([false, true])('Haushalt und private Liste verwenden denselben Vertrag · Android %s', async android => {
  const me = { id: crypto.randomUUID(), displayName: 'Alex' };
  const household = api.paths['/api/v1/me/household'];
  const items = api.paths['/api/v1/me/shopping-list/items'];
  const item = { name: 'Kaffee', quantity: 0.5, unit: 'kg', privateNote: null };
  const membership = { name: 'Zuhause', role: 'ADMIN', id: crypto.randomUUID() };
  const saved = { ...item, id: crypto.randomUUID() };
  const request = vi.fn()
    .mockResolvedValueOnce(Response.json(me))
    .mockResolvedValueOnce(new Response(null, { status: 204 }))
    .mockRejectedValueOnce(new Error('Verbindung unterbrochen'))
    .mockResolvedValueOnce(Response.json(membership))
    .mockResolvedValueOnce(Response.json(saved, { status: 201 }))
    .mockResolvedValueOnce(Response.json(saved))
    .mockResolvedValueOnce(Response.json([saved]));
  const model = createAccount({ request, android, uuid: () => crypto.randomUUID(), storage: {
    get: async key => key === 'sp-token' ? 'test' : null, remove: vi.fn(), set: vi.fn()
  } });
  try {
    await model.act('start');
    expect(await model.getHousehold()).toBeNull();
    const create = model.householdCreation('Zuhause');
    await expect(create()).rejects.toThrow();
    const actual = await create();
    expect(validator.validate(household.get.responses[200].content['application/json'].schema, actual)).toBe(true);
    const add = model.privateItemCreation(item);
    expect(await add()).toEqual(saved);
    expect(await add()).toEqual(saved);
    const list = await model.getPrivateItems();
    expect(validator.validate(items.get.responses[200].content['application/json'].schema, list)).toBe(true);
    const calls = request.mock.calls.slice(1);
    expect(calls.map(([url]) => url)).toEqual([
      ...Array(3).fill('/api/v1/me/household'), ...Array(3).fill('/api/v1/me/shopping-list/items')
    ]);
    expect(calls.map(([, options]) => options.method)).toEqual(['GET', 'POST', 'POST', 'POST', 'POST', 'GET']);
    for (const [, options] of calls) {
      expect(options.headers['X-Client']).toBe(android ? 'android' : 'web');
      expect(options.headers.Authorization).toBe(android ? 'Bearer test' : undefined);
      expect(options.credentials).toBe(android ? 'omit' : 'same-origin');
    }
    const keys = calls.map(([, options]) => options.headers['Idempotency-Key']);
    expect(keys[1]).toBe(keys[2]);
    expect(keys[3]).toBe(keys[4]);
    expect(keys[1]).not.toBe(keys[3]);
    const overview = { shopping: { total: 0, today: 0, shared: 0, preview: [] }, household: null, notifications: 0 };
    request.mockResolvedValueOnce(Response.json(overview));
    expect(await model.getOverview()).toEqual(overview);
    expect(request.mock.calls.at(-1)?.[0]).toBe('/api/v1/me/overview');
    expect(validator.validate(api.paths['/api/v1/me/overview'].get.responses[200].content['application/json'].schema,
      overview)).toBe(true);
    for (const [index, operation] of [[1, household.post], [3, items.post]] as const) {
      expect(validator.validate(operation.parameters[0].schema, keys[index])).toBe(true);
      expect(validator.validate(operation.requestBody.content['application/json'].schema,
        JSON.parse(calls[index][1].body))).toBe(true);
    }
    await model.act('invalidate');
    await expect(create()).rejects.toThrow();
    await expect(add()).rejects.toThrow();
    await expect(model.getOverview()).rejects.toThrow();
    expect(request).toHaveBeenCalledTimes(8);
  } finally { model.dispose(); }
});

test.each([false, true])('Einladungen, Reservierung und Teilabschluss entsprechen OpenAPI · Android %s', async android => {
  const home = crypto.randomUUID(), trip = crypto.randomUUID(), item = crypto.randomUUID();
  const request = vi.fn().mockResolvedValueOnce(Response.json({id: crypto.randomUUID(), displayName: 'Alex'}));
  const model = createAccount({ request, android, uuid: () => crypto.randomUUID(), storage: {
    get: async key => key === 'sp-token' ? 'test' : null, remove: vi.fn(), set: vi.fn()
  } });
  const trips = '/api/v1/households/{householdId}/shopping-trips';
  const invite = '/api/v1/invitations/preview';
  const line = {itemId: item, name: 'Milch', quantity: 0.5, unit: 'Liter', ownerName: 'Alex'};
  const opened = {id: trip, shopperName: 'Alex', mine: true, status: 'OPEN', version: 1, items: [line]};
  const membershipId=crypto.randomUUID();
  const action={membershipId,eventId:crypto.randomUUID(),positionId:crypto.randomUUID(),expected:[{itemId:item,quantity:0.5}]};
  const state={revision:1,membershipId,positions:[],trips:[opened],versions:{},serverTime:new Date().toISOString()};
  const operations = [
    { path: trips+'/cards',method:'post',run:()=>model.applyShoppingCard(home,action),response:{code:'APPLIED',state} },
    { path: trips+'/cards',method:'post',run:()=>model.applyShoppingCard(home,{...action,eventId:crypto.randomUUID(),
      tripId:trip,corrected:[{itemId:item,quantity:0}]}),response:{code:'REPLAY',state} },
    { path:'/api/v1/households/{householdId}/shopping-list/sync/changes/{membershipId}',method:'get',
      run:()=>model.shoppingRevision(home,membershipId),response:{revision:1} },
    { path: invite, method: 'post', run: () => model.previewInvitation('x'.repeat(43)),
      response: {householdName: 'Zuhause', inviterDisplayName: 'Alex'} },
    { path: trips, method: 'post', run: () => model.shoppingTripCreation(home)(), response: opened },
    { path: trips + '/{tripId}/items/{itemId}', method: 'put', run: () => model.setTripQuantity(home, trip, item, 0.5, 0), response: opened },
    { path: trips + '/{tripId}/complete', method: 'post',
      run: () => model.completeTrip(home, trip, 1, [{itemId: item, quantity: 0.5}]), response: {...opened, status: 'COMPLETED', version: 2} }
  ];
  try {
    await model.act('start');
    for (const {path, method, run, response} of operations) {
      request.mockResolvedValueOnce(Response.json(response));
      const actual = await run();
      const [url, options] = request.mock.lastCall!;
      expect(url).toBe(path.replace('{householdId}', home).replace('{tripId}', trip).replace('{itemId}', item).replace('{membershipId}',membershipId));
      expect(options.method).toBe(method.toUpperCase());
      const op = api.paths[path][method];
      if (op.requestBody) expect(validator.validate(op.requestBody.content['application/json'].schema,
        JSON.parse(options.body))).toBe(true);
      else expect(options.body).toBeUndefined();
      expect(validator.validate(op.responses[200].content['application/json'].schema, actual)).toBe(true);
    }
    request.mockResolvedValueOnce(Response.json({code: 'QUANTITY_UNAVAILABLE'}, {status: 409}));
    await expect(model.setTripQuantity(home, trip, item, 1, 0)).rejects.toMatchObject({status: 409, code: 'QUANTITY_UNAVAILABLE'});
  } finally { model.dispose(); }
});

test.each([false,true])('Ein bearbeitetes Feld verwendet die Version der geöffneten Liste · Android %s', async android => {
  const home=crypto.randomUUID(), position=crypto.randomUUID(), membershipId=crypto.randomUUID();
  const serverTime='2026-12-28T10:00:00.000Z';
  const editContext={membershipId,serverTime,versions:{['NAME:'+position]:8}};
  const request=vi.fn().mockResolvedValueOnce(Response.json({id:crypto.randomUUID(),displayName:'Alex'}))
    .mockResolvedValueOnce(Response.json([{id:position,name:'Glas',unit:'Stück',quantity:1,shares:[],editContext}]))
    .mockRejectedValueOnce(new Error('Antwort unterbrochen'))
    .mockResolvedValueOnce(Response.json({status:'CONFLICT',version:12}));
  const model=createAccount({request,android,uuid:() => crypto.randomUUID(),storage:{
    get:async key => key==='sp-token'?'test':null, set:vi.fn(), remove:vi.fn()
  }});
  try {
    await model.act('start');
    const [row]=await model.getShoppingPositions(home);
    await expect(model.renameShoppingPosition(home,position,'Vorratsglas',row.editContext)).rejects.toMatchObject({code:'CONNECTION_UNCONFIRMED'});
    const lost=request.mock.lastCall![1].body;
    await expect(model.renameShoppingPosition(home,position,'Vorratsglas',row.editContext)).rejects.toThrow('Vorratsglas');
    const [url,options]=request.mock.lastCall!;
    expect(url).toBe('/api/v1/households/'+home+'/shopping-list/sync');
    const payload=JSON.parse(options.body);
    expect(options.body).toBe(lost);
    expect(payload).toMatchObject({baseVersion:8,membershipId,anchorTime:serverTime,field:'NAME',targetId:position,value:'Vorratsglas'});
    const schema=api.paths['/api/v1/households/{householdId}/shopping-list/sync'].post.requestBody.content['application/json'].schema;
    expect(validator.validate(schema,payload)).toBe(true);
    expect(validator.validate(schema,{...payload,value:1})).toBe(false);
    expect(validator.validate(schema,{...payload,field:'OPEN_QUANTITY',value:1})).toBe(true);
  } finally { model.dispose(); }
});

test('IDEM-01 · Wiederholung einer Absicht behält den Schlüssel, neue Absicht wechselt ihn', async () => {
  const operation = api.paths['/api/v1/users'].post;
  const keys: string[] = [];
  const input = operation.requestBody.content['application/json'];
  const output = operation.responses[201].content['application/json'];
  const request: typeof fetch = async (url, init) => {
    expect(url).toBe('/api/v1/users');
    expect(init?.method).toBe('POST');
    const key = new Headers(init?.headers).get('Idempotency-Key')!;
    expect(validator.validate(operation.parameters[0].schema, key)).toBe(true);
    keys.push(key);
    expect(validator.validate(input.schema, JSON.parse(String(init?.body)))).toBe(true);
    return Response.json(output.example, {status:201});
  };
  const submit = registrationIntent(request);
  for (const invoke of [submit, submit, registrationIntent(request)]) {
    const response = await invoke(input.example);
    expect(validator.validate(output.schema, await response.json())).toBe(true);
  }
  expect(keys[0]).toBe(keys[1]);
  expect(keys[2]).not.toBe(keys[0]);
});

test('LOG-11-3 · Timeout, HTTP-Fehler, fremde Routen und Telemetrie', async () => {
  vi.useFakeTimers();
  try {
    const report = vi.fn();
    const raw = vi.fn().mockImplementationOnce(() => new Promise(() => {}))
      .mockImplementation(() => new Response(null, {status:502}));
    const request = businessFetch(raw, () => crypto.randomUUID(), report);
    const late = isBackendReady(request);
    await vi.advanceTimersByTimeAsync(5000);
    expect(await late).toBe(false);
    expect(await isBackendReady(request)).toBe(false);
    await request('/api/telemetry/logs');
    await request('https://example.invalid/api/health');
    const ids = raw.mock.calls.map(([,init]) => init?.headers?.get('X-Correlation-ID'));
    expect(ids[0]).not.toBe(ids[1]);
    expect(ids.slice(2)).toEqual([undefined, undefined]);
    expect(report.mock.calls).toEqual([['API_TIMEOUT',ids[0]],['API_FAILURE',ids[1]]]);
  } finally { vi.useRealTimers(); }
});

test('#95 · nur personenbezogene Anteile enthalten eine Mitglieds-ID', () => {
  const valid = validator.compile(api.components.schemas.HouseholdItem);
  const row = {id:crypto.randomUUID(),name:'Glas',unit:'Stück',quantity:1};
  for (const recipient of ['SELF','MEMBER']) {
    const share = {...row,recipient,ownerName:'Alex'};
    expect(valid({...share,membershipId:crypto.randomUUID()})).toBe(true);
    expect(valid({...share,membershipId:null})).toBe(false);
    expect(valid(share)).toBe(false);
  }
  const all = {...row,recipient:'ALL',ownerName:null};
  expect(valid({...all,membershipId:null})).toBe(true);
  expect(valid({...all,membershipId:crypto.randomUUID()})).toBe(false);
});
