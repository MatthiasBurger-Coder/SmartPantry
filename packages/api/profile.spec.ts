import { expect, test, vi } from 'vitest';
import { createAccount } from './index.js';
import { changes, draft, emptyAddress, invalid, profileLabels } from './profile.js';

const address = { street: 'Testweg', houseNumber: '12a', postalCode: '01067',
  city: 'Dresden', addressAddition: 'Hof', countryCode: 'DE' };
const data = { email: 'alex@example.invalid', displayName: 'Alex', firstName: 'A', lastName: 'B',
  phoneNumber: '+4912345', address };
const original = draft(data);

test('Leeres Profil zeigt nur vorhandene Werte und eine schreibgeschützte E-Mail', () => {
  const { email, displayName } = data;
  expect(draft({ email, displayName, address: null })).toEqual({
    email, displayName, firstName: '', lastName: '', phoneNumber: '', ...emptyAddress
  });
  expect(draft({ ...data, address: { ...address, addressAddition: null } }).addressAddition).toBe('');
  expect(() => draft({ email })).toThrow();
  expect(() => draft({ displayName })).toThrow();
});

test('Feldpfade ergeben deutsche Hinweise ohne Echo unbekannter Eingaben', () => {
  for (const [field, label] of Object.entries(profileLabels)) {
    expect(label.length).toBeGreaterThan(0);
    const error = invalid(field in address ? 'address.' + field : field);
    expect(error.profileError).toBe(field);
    expect(error.message).toContain(label + ': ');
    if (field === 'countryCode') expect(error.message).toContain('DE');
    else if (field === 'phoneNumber') expect(error.message).toContain('+');
    else expect(error.message).toContain('Eingabe');
  }
  for (const path of [undefined, 'unknown', 'otheraddress.city'])
    expect(invalid(path)).toEqual({ profileError: null, message: 'Bitte prüfe deine Angaben.' });
});

test('Nur Änderungen senden und die vollständige Anschrift erhalten', () => {
  expect(changes(original, { ...original })).toEqual({ patch: {} });
  for (const field of ['firstName', 'lastName', 'phoneNumber'])
    expect(changes(original, { ...original, [field]: ' ' })).toEqual({ patch: { [field]: null } });
  expect(changes(original, { ...original, ...emptyAddress })).toEqual({ patch: { address: null } });
  expect(changes(original, { ...original, ...emptyAddress, street: ' ' })).toEqual({ patch: { address: null } });
  expect(changes(original, { ...original, city: ' Bonn ', countryCode: 'de' }))
    .toEqual({ patch: { address: { ...address, city: 'Bonn' } } });
  expect(changes(original, { ...original, addressAddition: '' }))
    .toEqual({ patch: { address: { ...address, addressAddition: null } } });
});

test.each(['displayName','street','houseNumber','postalCode','city','countryCode'])(
  'Pflichtfeld %s blockiert die komplette Änderung', field => {
    expect(changes(original, { ...original, firstName: 'Neu', [field]: ' ' }).profileError).toBe(field);
  });

test.each(['1DE','DE1'])('Ungültiges Länderkürzel %s', countryCode => {
  expect(changes(original, { ...original, countryCode }).profileError).toBe('countryCode');
});

test.each(['abc', '0049', '+01', '+1', 'x+12', '+1234567890123456'])('Ungültige Nummer %s', phoneNumber => {
  expect(changes(original, { ...original, phoneNumber }).profileError).toBe('phoneNumber');
});

test.each(['+12', '+123456789012345'])('Gültige Nummer %s', phoneNumber => {
  expect(changes(original, { ...original, phoneNumber })).toEqual({ patch: { phoneNumber } });
});

test.each(['profile', 'saveProfile'] as const)('Spätes %s überschreibt weder Konto noch laufende Anfrage', async action => {
  const request = vi.fn();
  const pending = Promise.withResolvers<Response>();
  const fresh = Promise.withResolvers<Response>();
  const model = createAccount({ request, uuid: crypto.randomUUID, storage: {
    get: async () => null, set: async () => {}, remove: async () => {}
  } });
  request.mockResolvedValueOnce(Response.json({ id: crypto.randomUUID(), displayName: 'Alex' }));
  await model.act('start');
  if (action === 'saveProfile') {
    request.mockResolvedValueOnce(Response.json(data));
    await model.act('profile');
    model.editProfile('displayName', 'Neu');
  }
  request.mockReturnValueOnce(pending.promise);
  const old = model.act(action);
  await model.act('invalidate');
  expect(model.snapshot()).toMatchObject({ name: '', profile: null, email: '' });
  request.mockResolvedValueOnce(Response.json({ id: crypto.randomUUID(), displayName: 'Bea' }));
  await model.act('start');
  request.mockReturnValueOnce(fresh.promise);
  const next = model.act('profile');
  pending.resolve(Response.json(data));
  await old;
  expect(model.snapshot()).toMatchObject({ name: 'Bea', profile: null, busy: true });
  fresh.resolve(new Response(null, { status: 401 }));
  await next;
  expect(model.snapshot()).toMatchObject({ screen: 'login', profile: null, busy: false, name: '' });
});
