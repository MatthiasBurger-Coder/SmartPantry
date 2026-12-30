// @vitest-environment jsdom
import React, { Profiler } from 'react';
import { afterAll, afterEach, beforeAll, expect, test, vi } from 'vitest';
import { act, cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react';
import { http, HttpResponse } from 'msw';
import { setupServer } from 'msw/node';
import { emptyOverview } from './overviewFixture';
import { Account } from './Account';

const alex = {id:'550e8400-e29b-41d4-a716-446655440000',displayName:'Alex'};
const home = {id:'h', name:'Zuhause', role:'MEMBER'};
const bread = {id:'i', name:'Brot', unit:'Stück', quantity:1, recipient:'ALL'};
const json = HttpResponse.json;
const session = '*/api/v1/session';
const positions = '*/h/shopping-list/sync';
const profile = '*/me/profile';
const server = setupServer(
  http.get('*/me/overview', () => json(emptyOverview)),
  http.get(session, () => json(alex)),
  http.get(profile, () => json({...alex,email:'alex@example.invalid'})),
  http.get('*/me/household', () => json(home)),
  http.get('*/me/household/details', () => json({...home,members:[]})),
  http.get('*/me/shopping-list/items', () => json([])),
  http.get(positions, () => json({positions:[{...bread,id:'p',shares:[bread]}],membershipId:'me',revision:1,
    trips:[{id:'t',mine:true,shopperName:'Alex',version:2,items:[{...bread,itemId:'i'}]}]})),
  http.get('*/h/shopping-list/sync/changes/me',()=>json({revision:1}))
);
beforeAll(() => server.listen({onUnhandledRequest:'error'}));
afterEach(() => {
  cleanup();
  server.resetHandlers();
  vi.restoreAllMocks();
  localStorage.clear();
});
afterAll(() => server.close());

const card = () => screen.findByRole('article',{name:'Brot im Korb von Alex'});
const click = async name => fireEvent.click(await screen.findByRole('button',{name,exact:true}));
function visibility(hidden) {
  vi.spyOn(document,'hidden','get').mockReturnValue(hidden);
  fireEvent(document,new Event('visibilitychange'));
}
function switchTab() {
  visibility(true);
  expect(screen.getByText('Sitzung wird geprüft …')).toBeTruthy();
  expect(document.querySelector('.dashboard')).toBeNull();
  visibility(false);
}
async function open(page = 'Gemeinschaftsliste', observe = () => {}) {
  const overview = vi.fn();
  render(<Profiler id="account" onRender={() => {
    observe();
    if (document.querySelector('.dashboard-greeting')) overview();
  }}><Account /></Profiler>);
  if (page === 'Gemeinschaftsliste') await click('Einkaufsliste');
  await click(page);
  if (page === 'Gemeinschaftsliste') await card();
  overview.mockClear();
  return overview;
}

test.each(['Gemeinschaftsliste','Einkaufsliste','Gemeinschaften','Mein Profil'])(
  '#98 AC1 · zweimal zurück zu %s ohne Zwischenübersicht', async page => {
    const overview = await open(page);
    async function check() {
      if (page === 'Gemeinschaftsliste') expect((await card()).textContent).toContain('1 Stück');
      if (page === 'Einkaufsliste') await screen.findByText('Persönliche Artikel');
      if (page === 'Gemeinschaften') await screen.findByText('Mitglieder (0)');
      if (page === 'Mein Profil') await screen.findByDisplayValue('alex@example.invalid');
    }
    await check();
    const get = vi.fn(() => json(alex));
    server.use(http.get(session,get));
    for (let i=1;i<=2;i++) {
      switchTab();
      await check();
      expect(get).toHaveBeenCalledTimes(i);
      expect(overview).not.toHaveBeenCalled();
    }
  });

function hold(path, value) {
  const started = Promise.withResolvers();
  const response = Promise.withResolvers();
  const completed = Promise.withResolvers();
  server.use(http.get(path, async () => {
    started.resolve();
    await response.promise;
    completed.resolve();
    return json(value);
  }, {once:true}));
  return {started:started.promise,release:() => act(async () => {
    response.resolve();
    await completed.promise;
  })};
}

test('#98 AC1 · unterbrochener erster Profilabruf', async () => {
  const old = hold(profile,{...alex,email:'old@example.invalid'});
  const overview = await open('Mein Profil');
  await old.started;
  switchTab();
  await screen.findByDisplayValue('alex@example.invalid');
  await old.release();
  expect(screen.queryByDisplayValue('old@example.invalid')).toBeNull();
  expect(overview).not.toHaveBeenCalled();
});

test('#98 AC3 · schnelle Rückkehr überholt verzögerte Sitzungsantwort', async () => {
  const overview = await open();
  const old = hold(session,{...alex,id:alex.id.slice(0,-1)+'1',displayName:'Lisa'});
  switchTab();
  await old.started;
  expect(document.querySelector('.dashboard')).toBeNull();
  switchTab();
  await card();
  await old.release();
  expect((await card()).textContent).toContain('1 Stück');
  expect(overview).not.toHaveBeenCalled();
});

test.each([401,503])('#98 AC2 · Sitzung %i sperrt den Inhalt', async status => {
  await open();
  server.use(http.get(session, () => new HttpResponse(null,{status})));
  switchTab();
  await screen.findByRole('heading',{name:'Anmelden'});
  expect(document.querySelector('.dashboard')).toBeNull();
});

test('#98 AC2 · anderes Konto übernimmt keine Navigation', async () => {
  const wrongPage = vi.fn();
  await open('Gemeinschaftsliste', () => {
    if (document.querySelector('.dashboard-identity')?.textContent.includes('Lisa') &&
        document.querySelector('.community-panel')) wrongPage();
  });
  server.use(http.get(session, () => json({...alex,id:alex.id.slice(0,-1)+'1',displayName:'Lisa'})));
  switchTab();
  await screen.findByText('Guten Morgen, Lisa!');
  expect(wrongPage).not.toHaveBeenCalled();
  expect(screen.queryByText('Meine Einkaufsliste')).toBeNull();
});

test.each([null,{...home,id:'other'}])('#98 AC3 · Haushalt entzogen oder gewechselt %j', async next => {
  await open();
  const read = vi.fn(() => json([]));
  server.use(http.get('*/me/household', () => next ? json(next) : new HttpResponse(null,{status:204})),
    http.get('*/shopping-list/sync',read));
  switchTab();
  await screen.findByText('Persönliche Artikel');
  expect(read).not.toHaveBeenCalled();
  expect(screen.queryByText('Brot')).toBeNull();
});

test.each([[positions,403],[positions,404]])('#98 AC3 · alte Antwort nach Ablehnung %s', async (path,status) => {
  await open();
  const old = hold(positions,[{...bread,id:'old',shares:[bread]}]);
  switchTab();
  await waitFor(() => expect(screen.getByText('Liste wird geladen …')).toBeTruthy());
  await old.started;
  server.use(http.get(path, () => new HttpResponse(null,{status})));
  switchTab();
  await screen.findByText('Persönliche Artikel');
  await old.release();
  expect(screen.queryByText('Brot')).toBeNull();
  expect(screen.queryByText('Einkaufskorb')).toBeNull();
});

test.each([[false,false],[false,true],[true,false],[true,true]])(
  '#98 A98-C1 · Artikel hinzufügen beendet (speichern=%s, gemeinsam=%s)', async (save, shared) => {
    const saved = {...bread,id:'personal'};
    if (save) server.use(http.post('*/me/shopping-list/items', () => json(saved,{status:201})));
    const overview = await open('Artikel hinzufügen');
    await screen.findByLabelText('Artikelname');
    if (save) {
      fireEvent.change(screen.getByLabelText('Artikelname'),{target:{value:'Brot'}});
      fireEvent.change(screen.getByLabelText('Einheit'),{target:{value:'Stück'}});
      await click('Hinzufügen');
      await screen.findByRole('listitem');
      server.use(http.get('*/me/shopping-list/items', () => json([saved])));
    } else await click('Abbrechen');
    if (shared) await click('Gemeinschaftsliste');
    const check = () => shared ? card() : screen.findByText('Persönliche Artikel');
    await check();
    for (let i=0;i<2;i++) {
      switchTab();
      await check();
      expect(screen.queryByLabelText('Artikelname')).toBeNull();
      expect(overview).not.toHaveBeenCalled();
    }
  });

test('#98 AC2 · Abmeldung verwirft die Auswahl', async () => {
  await open();
  server.use(http.delete(session, () => new HttpResponse(null,{status:204})));
  await click('Abmelden');
  await screen.findByRole('heading',{name:'Anmelden'});
  visibility(true);
  visibility(false);
  expect(screen.queryByText('Brot')).toBeNull();
  expect(screen.getByRole('heading',{name:'Anmelden'})).toBeTruthy();
});

test('#98 I98-2 · erneuter Klick während der Einkaufsprüfung erhält keine entzogene Auswahl', async () => {
  await open();
  const waiting = Promise.withResolvers();
  const denied = Promise.withResolvers();
  server.use(http.get(positions, async () => {
    waiting.resolve();
    await denied.promise;
    return new HttpResponse(null,{status:403});
  },{once:true}));
  switchTab();
  await waiting.promise;
  await click('Gemeinschaftsliste');
  denied.resolve();
  await screen.findByText('Persönliche Artikel');
  switchTab();
  await screen.findByText('Persönliche Artikel');
  expect(screen.queryByText('Einkaufskorb')).toBeNull();
});
