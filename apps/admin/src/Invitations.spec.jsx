// @vitest-environment jsdom
import React from 'react';
import { afterEach, expect, test, vi } from 'vitest';
import { cleanup, fireEvent, render, screen, within } from '@testing-library/react';
import { withOverview } from './overviewFixture';
import { Account } from './Account';

const user = {id:'550e8400-e29b-41d4-a716-446655440000', displayName:'Lisa'};
const token = 'A'.repeat(43);
const inviteUrl = '/invite#' + token;
const button = name => screen.getByRole('button', {name, exact:true});
afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
  localStorage.clear();
  window.history.replaceState(null, '', '/');
});

test('HH-05 · Einladungsabsicht bleibt bis zur Anmeldung im Arbeitsspeicher, Ablehnen sendet keinen Beitritt', async () => {
  history.replaceState(null, '', inviteUrl);
  const request = vi.fn().mockResolvedValueOnce(new Response(null, {status:401}))
    .mockResolvedValueOnce(Response.json(user))
    .mockResolvedValueOnce(Response.json({householdName:'Zuhause',inviterDisplayName:'Alex'}));
  vi.stubGlobal('fetch', withOverview(request));
  render(<Account />);
  await screen.findByRole('heading', {name:'Anmelden'});
  expect(location.hash).toBe('');
  expect(screen.getByRole('link',{name:'In Android-App öffnen'}).getAttribute('href')).toBe('smartpantry://invite#' + token);
  fireEvent.change(screen.getByLabelText('E-Mail-Adresse'), {target:{value:'lisa@example.invalid'}});
  fireEvent.change(screen.getByLabelText('Passwort'), {target:{value:'synthetic-password'}});
  fireEvent.click(button('Anmelden'));
  await screen.findByText('Zuhause');
  expect(screen.getByText('Alex')).toBeTruthy();
  fireEvent.click(button('Ablehnen'));
  await screen.findByRole('heading', {name:'Guten Morgen, Lisa!'});
  expect(request.mock.calls.map(([url]) => url)).toEqual([
    '/api/v1/session','/api/v1/session','/api/v1/invitations/preview'
  ]);
  expect(location.pathname).toBe('/');
  expect(localStorage.length).toBe(0);
});

test('HH-05 · ungültige oder bereits widerrufene Einladung bietet Zurück ohne Beitritt', async () => {
  history.replaceState(null, '', inviteUrl);
  const request = vi.fn().mockResolvedValueOnce(Response.json(user)).mockResolvedValueOnce(new Response(null,{status:410}));
  vi.stubGlobal('fetch', withOverview(request));
  render(<Account />);
  expect((await screen.findByRole('alert')).textContent).toContain('ungültig');
  expect(screen.queryByRole('button', {name:'Beitreten'})).toBeNull();
  fireEvent.click(button('Zurück'));
  await screen.findByRole('heading', {name:'Guten Morgen, Lisa!'});
});

test('HH-03/05 · die Mitgliederansicht zeigt die freigegebenen Felder und erlaubt den eigenen Alias', async () => {
  const home = {id: user.id, name:'Zuhause', role:'MEMBER'};
  const details = {...home,membershipId:user.id,personalName:null,
    members:[{id:user.id,displayName:'Lisa',role:'MEMBER'}]};
  const request = vi.fn().mockResolvedValueOnce(Response.json(user))
    .mockResolvedValueOnce(Response.json(home)).mockResolvedValueOnce(Response.json(details))
    .mockResolvedValueOnce(Response.json({...details,personalName:'Mein Zuhause'}));
  vi.stubGlobal('fetch', withOverview(request));
  render(<Account />);
  await screen.findByRole('heading',{name:'Guten Morgen, Lisa!'});
  fireEvent.click(button('Gemeinschaften'));
  const members = await screen.findByRole('region',{name:'Haushaltsmitglieder'});
  expect(within(members).getByText('Lisa')).toBeTruthy();
  expect(screen.queryByText('Mitglied einladen')).toBeNull();
  expect(screen.queryByText('Gemeinsamen Namen ändern')).toBeNull();
  fireEvent.click(button('Persönlichen Namen ändern'));
  fireEvent.change(screen.getByLabelText('Mein Haushaltsname (optional)'),{target:{value:'Mein Zuhause'}});
  fireEvent.click(button('Namen speichern'));
  await screen.findByRole('heading',{name:'Mein Zuhause'});
  expect(JSON.parse(request.mock.lastCall[1].body)).toEqual({personalName:'Mein Zuhause'});
  fireEvent.click(button('Haushalt verlassen'));
  fireEvent.click(button('Abbrechen'));
  expect(request.mock.calls.some(([, options]) => options.method === 'DELETE')).toBe(false);
});
