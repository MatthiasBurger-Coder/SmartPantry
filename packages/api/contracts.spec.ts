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
