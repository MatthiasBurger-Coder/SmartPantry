// @vitest-environment jsdom
import React from 'react';
import { afterEach, expect, test, vi } from 'vitest';
import { act, cleanup, fireEvent, render, screen, within } from '@testing-library/react';
import { Account } from './Account';

const alex = { id: '550e8400-e29b-41d4-a716-446655440000', displayName: 'Alex' };
const empty = { displayName: 'Alex', email: 'alex@example.invalid', firstName: null,
  lastName: null, phoneNumber: null, address: null };
const address = { street: 'Testweg', houseNumber: '12a', postalCode: '01067', city: 'Dresden',
  countryCode: 'DE', addressAddition: 'Hof' };
const click = name => fireEvent.click(screen.getByRole('button', { name }));
const change = (name, value) => fireEvent.change(screen.getByLabelText(name), { target: { value } });

async function overview(name) {
  const heading = await screen.findByRole('heading', { name: `Guten Morgen, ${name}!` });
  expect(document.activeElement).toBe(heading);
  const account = screen.getByRole('region', { name: 'Benutzerkonto' });
  expect(within(account).getByText(name)).toBeTruthy();
  expect(screen.getByText('Familie Alex (3 Mitglieder)')).toBeTruthy();
}

async function open(data = empty) {
  const request = vi.fn().mockResolvedValueOnce(Response.json(alex)).mockResolvedValueOnce(Response.json(data));
  vi.stubGlobal('fetch', request);
  render(<Account />);
  await overview('Alex');
  click('Mein Profil');
  await screen.findByLabelText('Anzeigename');
  return request;
}

afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
  localStorage.clear();
});

test.each([null, 'Testhaushalt'])('HOME-01 · Übersicht unabhängig vom Haushalt (%j)', async household => {
  const displayName = 'Alexandra ' + 'M'.repeat(60);
  const request = vi.fn().mockResolvedValueOnce(Response.json({ ...alex, displayName, household }));
  vi.stubGlobal('fetch', request);
  render(<Account />);
  await overview(displayName);
  expect(screen.getByRole('button', { name: 'Übersicht' }).getAttribute('aria-current')).toBe('page');
  expect(request).toHaveBeenCalledTimes(1);
});

test('Das Profil bleibt neben dem Menü, Demoziele erhalten den Entwurf und Übersicht bricht ab', async () => {
  const request = await open();
  const menu = screen.getByRole('navigation', { name: 'Hauptnavigation' });
  const account = screen.getByRole('region', { name: 'Benutzerkonto' });
  expect(within(account).getByRole('button', { name: 'Mein Profil', current: 'page' })).toBeTruthy();
  expect(within(menu).getByRole('button', { name: 'Übersicht' }).hasAttribute('aria-current')).toBe(false);
  expect(screen.getByRole('button', { name: 'Abmelden' })).toBeTruthy();
  change('Anzeigename', 'Entwurf');
  click('Einstellungen');
  click('Schließen');
  click('Mein Profil');
  expect(screen.getByLabelText('Anzeigename').value).toBe('Entwurf');
  expect(within(account).getByText('Alex')).toBeTruthy();
  click('Übersicht');
  await overview('Alex');
  expect(screen.getByRole('navigation')).toBe(menu);
  expect(screen.queryByLabelText('Anzeigename')).toBeNull();
  expect(request.mock.calls.map(([, options]) => options.method)).toEqual(['GET', 'GET']);
});

test('ACC-3 · nur die bestätigte Profiländerung übersteht einen Neustart', async () => {
  const saved = { ...empty, displayName: 'Sam' };
  const request = vi.fn().mockResolvedValueOnce(Response.json(alex))
    .mockResolvedValueOnce(Response.json(empty))
    .mockResolvedValueOnce(Response.json(saved))
    .mockResolvedValueOnce(Response.json({ ...alex, displayName: 'Sam' }))
    .mockResolvedValueOnce(Response.json(saved))
    .mockResolvedValueOnce(new Response(null, { status: 204 }));
  vi.stubGlobal('fetch', request);
  const first = render(<Account />);
  await overview('Alex');
  fireEvent.click(screen.getByRole('checkbox', { name: /Milch/ }));
  click('Mein Profil');
  await screen.findByLabelText('Anzeigename');
  change('Anzeigename', 'Sam');
  click('Speichern');
  await overview('Sam');
  first.unmount();
  render(<Account />);
  await overview('Sam');
  expect(screen.getByRole('checkbox', { name: /Milch/ }).checked).toBe(false);
  click('Mein Profil');
  expect((await screen.findByLabelText('Anzeigename')).value).toBe('Sam');
  change('Anzeigename', 'Kim');
  click('Abbrechen');
  await overview('Sam');
  click('Abmelden');
  await screen.findByRole('heading', { name: 'Anmelden' });
  expect(screen.queryByRole('navigation')).toBeNull();
  expect(request.mock.calls.map(([, options]) => options.method))
    .toEqual(['GET', 'GET', 'PATCH', 'GET', 'GET', 'DELETE']);
});

test('HOME-05a · abgelehnter Anzeigename bleibt im Editor und ändert die Übersicht nicht', async () => {
  const request = await open();
  change('Anzeigename', 'Pat');
  request.mockResolvedValueOnce(Response.json({ fields: ['displayName'] }, { status: 400 }));
  click('Speichern');
  expect((await screen.findByRole('alert')).textContent).toContain('Anzeigename');
  expect(document.activeElement).toBe(screen.getByLabelText('Anzeigename'));
  click('Abbrechen');
  await overview('Alex');
});

test('HOME-05a · verlorene Antwort erfordert GET und wiederholt das Speichern nicht', async () => {
  const request = await open();
  change('Anzeigename', 'Sam');
  request.mockRejectedValueOnce(Error()).mockResolvedValueOnce(Response.json({ ...empty, displayName: 'Sam' }));
  click('Speichern');
  await screen.findByRole('button', { name: 'Profil neu laden' });
  expect(screen.queryByRole('button', { name: 'Speichern' })).toBeNull();
  click('Profil neu laden');
  await screen.findByRole('button', { name: 'Speichern' });
  expect(screen.getByLabelText('Anzeigename').value).toBe('Sam');
  click('Abbrechen');
  await overview('Sam');
  expect(request.mock.calls.map(([, options]) => options.method)).toEqual(['GET', 'GET', 'PATCH', 'GET']);
});

test('HOME-06a · ein anderer Tab beendet die Übersicht samt Auswahl und Rückmeldung', async () => {
  const request = vi.fn().mockResolvedValueOnce(Response.json(alex))
    .mockResolvedValueOnce(Response.json({ ...alex, id: '550e8400-e29b-41d4-a716-446655440001', displayName: 'Bea' }));
  vi.stubGlobal('fetch', request);
  render(<Account />);
  await overview('Alex');
  fireEvent.click(screen.getByLabelText('Eier (10er Pack)'));
  click('Bon hochladen');
  fireEvent(window, new StorageEvent('storage', { key: 'sp-login', newValue: '1' }));
  expect(screen.queryByRole('dialog')).toBeNull();
  expect(screen.queryByRole('navigation')).toBeNull();
  change('E-Mail-Adresse', 'bea@example.invalid');
  change('Passwort', 'synthetisches Passwort');
  click('Anmelden');
  await overview('Bea');
  expect(screen.getAllByRole('checkbox').every(box => !box.checked)).toBe(true);
});

test('Rückkehr zum Tab zeigt bei abgelaufener Sitzung keinen Entwurf', async () => {
  const request = await open();
  change('Vorname', 'Entwurf');
  const hidden = vi.spyOn(document, 'hidden', 'get').mockReturnValue(true);
  try {
    fireEvent(document, new Event('visibilitychange'));
    expect(screen.queryByDisplayValue('Entwurf')).toBeNull();
    request.mockResolvedValueOnce(new Response(null, { status: 401 }));
    hidden.mockReturnValue(false);
    fireEvent(document, new Event('visibilitychange'));
    await screen.findByRole('heading', { name: 'Anmelden' });
    expect(screen.queryByText('Alex')).toBeNull();
  } finally { hidden.mockRestore(); }
});

test('P54-1 · Abbruch verwirft den Entwurf und öffnet das Profil erneut vom Server', async () => {
  const request = await open();
  const email = screen.getByLabelText(/E-Mail-Adresse/);
  expect(email.readOnly).toBe(true);
  expect(email.value).toBe(empty.email);
  expect(screen.getByLabelText('Vorname').value).toBe('');
  expect(screen.getByRole('button', { name: 'Abmelden' }).disabled).toBe(false);
  change('Anzeigename', 'Entwurf');
  click('Abbrechen');
  await overview('Alex');
  request.mockResolvedValueOnce(Response.json(empty));
  click('Mein Profil');
  expect((await screen.findByLabelText('Anzeigename')).value).toBe('Alex');
  expect(request.mock.calls.map(([, options]) => options.method)).toEqual(['GET', 'GET', 'GET']);
});

test('P54-2 · Teilanschrift blockieren, vollständig senden und bestätigten Namen anzeigen', async () => {
  const request = await open();
  change('Anzeigename', 'Test');
  change('Straße', address.street);
  change('Hausnummer', address.houseNumber);
  change('Postleitzahl', address.postalCode);
  change('Ländercode', address.countryCode);
  change('Adresszusatz', address.addressAddition);
  click('Speichern');
  expect((await screen.findByRole('alert')).textContent).toContain('Ort');
  expect(document.activeElement).toBe(screen.getByLabelText('Ort'));
  expect(request).toHaveBeenCalledTimes(2);
  change('Ort', address.city);
  request.mockResolvedValueOnce(Response.json({ ...empty, displayName: 'Bestätigt', address }));
  click('Speichern');
  await overview('Bestätigt');
  expect(request.mock.calls[2][0]).toBe('/api/v1/me/profile');
  expect(request.mock.calls[2][1].method).toBe('PATCH');
  expect(JSON.parse(request.mock.calls[2][1].body)).toEqual({ displayName: 'Test', address });
});

test.each([
  ['Vorname', { firstName: null }],
  ['Nachname', { lastName: null }],
  ['Telefonnummer', { phoneNumber: null }],
  ['Anschrift entfernen', { address: null }],
  ['Hausnummer', { address: { ...address, houseNumber: '13' } }]
])('P54-2 · isolierte Änderung – %s', async (name, patch) => {
  const data = { ...empty, firstName: 'Alex', lastName: 'Test', phoneNumber: '+4915123456789', address };
  const request = await open(data);
  if (name === 'Anschrift entfernen') click(name);
  else change(name, name === 'Hausnummer' ? '13' : '');
  request.mockResolvedValueOnce(Response.json({ ...data, ...patch }));
  click('Speichern');
  await overview('Alex');
  expect(JSON.parse(request.mock.calls[2][1].body)).toEqual(patch);
});

test('P54-3 · Serverfehler führt zum betroffenen Feld, unklare Antwort erfordert erneuten Abruf', async () => {
  const request = await open({ ...empty, address });
  change('Ort', 'Test');
  request.mockResolvedValueOnce(Response.json({ code: 'INVALID', fields: ['address.city'] }, { status: 400 }));
  click('Speichern');
  const message = await screen.findByRole('alert');
  expect(message.textContent).toContain('Ort');
  expect(document.activeElement.getAttribute('aria-describedby')).toBe(message.id);
  change('Ort', 'Berlin');
  request.mockRejectedValueOnce(Error());
  click('Speichern');
  await screen.findByRole('button', { name: 'Profil neu laden' });
  expect(screen.queryByRole('button', { name: 'Speichern' })).toBeNull();
  request.mockResolvedValueOnce(Response.json(empty));
  click('Profil neu laden');
  await screen.findByRole('button', { name: 'Speichern' });
  expect(screen.getByLabelText('Ort').value).toBe('');
  expect(request.mock.calls.map(([, init]) => init.method)).toEqual(['GET','GET','PATCH','PATCH','GET']);
});

test('P54-3 · 401 entfernt den Entwurf', async () => {
  const request = await open();
  change('Vorname', 'Privat');
  request.mockResolvedValueOnce(new Response(null, { status: 401 }));
  click('Speichern');
  await screen.findByRole('heading', { name: 'Anmelden' });
  expect(screen.queryByDisplayValue('Privat')).toBeNull();
  expect(screen.queryByDisplayValue(empty.email)).toBeNull();
});

test.each(['GET','PATCH'])('P54-3 · späte %s-Antwort nach Kontowechsel ignorieren', async method => {
  const request = await open();
  const late = Promise.withResolvers();
  request.mockReturnValueOnce(late.promise)
    .mockResolvedValueOnce(new Response(null, { status: 204 }))
    .mockResolvedValueOnce(Response.json({ ...alex, id: '550e8400-e29b-41d4-a716-446655440001', displayName: 'Bea' }));
  if (method === 'GET') {
    click('Abbrechen');
    click('Mein Profil');
  } else {
    change('Vorname', 'Privat');
    click('Speichern');
  }
  await vi.waitFor(() => expect(request.mock.calls[2]?.[1].method).toBe(method));
  click('Abmelden');
  await screen.findByRole('heading', { name: 'Anmelden' });
  change('E-Mail-Adresse', 'bea@example.invalid');
  change('Passwort', 'synthetisches Passwort');
  click('Anmelden');
  await overview('Bea');
  await act(async () => late.resolve(Response.json({ ...empty, firstName: 'Privat' })));
  fireEvent.popState(window);
  await overview('Bea');
  expect(screen.queryByDisplayValue('Privat')).toBeNull();
  expect(screen.queryByDisplayValue(empty.email)).toBeNull();
});

test.each(['sp-login', 'sp-logout'])('P54-3 · %s aus anderem Tab räumt die Profilansicht', async key => {
  await open();
  fireEvent(window, new StorageEvent('storage', { key, newValue: '1' }));
  await screen.findByRole('heading', { name: 'Anmelden' });
  expect(screen.queryByDisplayValue(empty.email)).toBeNull();
});

test('P54-3 · kein privater Entwurf im Zurück-Cache', async () => {
  await open();
  change('Anzeigename', 'Privat');
  fireEvent(window, new PageTransitionEvent('pagehide', { persisted: true }));
  await screen.findByRole('heading', { name: 'Anmelden' });
  expect(screen.queryByDisplayValue('Privat')).toBeNull();
  expect(screen.queryByDisplayValue(empty.email)).toBeNull();
});
