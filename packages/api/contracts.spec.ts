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
