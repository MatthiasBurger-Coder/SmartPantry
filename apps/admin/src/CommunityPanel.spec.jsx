// @vitest-environment jsdom
import React from 'react';
import { afterEach, expect, test, vi } from 'vitest';
import { cleanup, fireEvent, render, screen, within } from '@testing-library/react';
import { withOverview } from './overviewFixture';
import { Account } from './Account';

const alex = { id: '550e8400-e29b-41d4-a716-446655440000', displayName: 'Alex' };
const id = '550e8400-e29b-41d4-a716-446655440001';
const button = name => screen.getByRole('button', { name, exact: true });
const change = (label, value) => fireEvent.change(screen.getByLabelText(label), { target: { value } });

async function overview() {
  const request = vi.fn().mockResolvedValueOnce(Response.json(alex));
  vi.stubGlobal('fetch', withOverview(request));
  render(<Account />);
  await screen.findByRole('heading', { name: 'Guten Morgen, Alex!' });
  return request;
}

afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
  localStorage.clear();
});

test('HH-01/02 · Abbruch schreibt nichts, Wiederholung gründet mit derselben Absicht', async () => {
  const request = await overview();
  request.mockResolvedValueOnce(new Response(null, {status: 204}));
  fireEvent.click(button('Gemeinschaften'));
  await screen.findByText('Du gehörst noch keinem Haushalt an.');
  expect(document.activeElement).toBe(screen.getByRole('heading', {name: 'Haushalt'}));
  fireEvent.click(button('Haushalt gründen'));
  change('Haushaltsname', 'Abbruch');
  fireEvent.click(button('Abbrechen'));
  expect(request.mock.calls.map(([, options]) => options.method)).toEqual(['GET', 'GET']);

  fireEvent.click(button('Haushalt gründen'));
  change('Haushaltsname', 'Zuhause');
  request.mockRejectedValueOnce(Error('Verbindung verloren'));
  fireEvent.click(button('Gründen'));
  await screen.findByRole('alert');
  const home = {id, name: 'Zuhause', role: 'ADMIN'};
  request.mockResolvedValueOnce(Response.json(home))
    .mockResolvedValueOnce(Response.json({...home, personalName:null, members:[]}))
    .mockResolvedValueOnce(Response.json([]));
  fireEvent.click(button('Gründen'));
  await screen.findByRole('heading', {name: 'Zuhause'});
  expect(screen.getByText('Deine Rolle: Admin')).toBeTruthy();
  const [first, retry] = request.mock.calls.filter(([, options]) => options.method === 'POST').map(([, options]) => options);
  expect(JSON.parse(first.body)).toEqual({name: 'Zuhause'});
  expect(first.headers['Idempotency-Key']).toBeTruthy();
  expect(retry.headers['Idempotency-Key']).toBe(first.headers['Idempotency-Key']);
});

test('HH-04 · privater Artikel bleibt am Konto, ein verspäteter Abruf erscheint nach Abmeldung nicht', async () => {
  const request = await overview();
  request.mockResolvedValueOnce(Response.json([]));
  fireEvent.click(button('Artikel hinzufügen'));
  await screen.findByLabelText('Artikelname');
  change('Artikelname', 'Kaffee');
  change('Menge', '0.5');
  change('Einheit', 'kg');
  change('Private Notiz (optional)', 'Mahlgrad prüfen');
  const input = {name: 'Kaffee', quantity: 0.5, unit: 'kg', privateNote: 'Mahlgrad prüfen'};
  request.mockResolvedValueOnce(Response.json({...input, id}, {status: 201}))
    .mockResolvedValueOnce(new Response(null, {status: 204}));
  fireEvent.click(button('Hinzufügen'));
  const list = await screen.findByRole('list');
  expect(within(list).getByText('Kaffee')).toBeTruthy();
  expect(list.textContent).toContain('0,5 kg');
  expect(list.textContent).toContain('Mahlgrad prüfen');
  const post = request.mock.calls.find(([, options]) => options.method === 'POST');
  expect(JSON.parse(post[1].body)).toEqual(input);
  const late = Promise.withResolvers();
  fireEvent.click(button('Übersicht'));
  request.mockReturnValueOnce(late.promise);
  fireEvent.click(button('Einkaufsliste'));
  request.mockResolvedValueOnce(new Response(null, {status: 204}));
  fireEvent.click(button('Abmelden'));
  await screen.findByRole('heading', {name: 'Anmelden'});
  late.resolve(Response.json([{...input, id}]));
  await late.promise;
  expect(screen.queryByText('Kaffee')).toBeNull();
  expect(screen.queryByRole('list')).toBeNull();
});
