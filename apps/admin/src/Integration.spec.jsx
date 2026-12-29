// @vitest-environment jsdom
import React from 'react';
import { afterAll, afterEach, beforeAll, expect, test, vi } from 'vitest';
import { cleanup, fireEvent, render, screen } from '@testing-library/react';
import { http, HttpResponse, delay } from 'msw';
import { setupServer } from 'msw/node';
import { Administration } from './Administration';
import { Account } from './Account';
import { LoggerProvider } from './LoggerProvider';

const server = setupServer();
const unexpected = [];
beforeAll(() => server.listen({ onUnhandledRequest: request => {
  unexpected.push(request.url);
  throw Error('Unerwartete Anfrage');
} }));
afterEach(() => {
  cleanup();
  server.resetHandlers();
  expect(unexpected.splice(0)).toEqual([]);
});
afterAll(() => server.close());

test('HH-04 · fehlgeschlagene Privatliste lässt sich ohne Beispieldaten neu laden', async () => {
  let lists = 0;
  server.use(
    http.get('*/api/v1/session', () => HttpResponse.json({
      id:'550e8400-e29b-41d4-a716-446655440000',displayName:'Alex'
    })),
    http.get('*/api/v1/me/shopping-list/items', () => ++lists === 1 ?
      new HttpResponse(null,{status:503}) : HttpResponse.json([])),
    http.get('*/api/v1/me/household', () => new HttpResponse(null,{status:204}))
  );
  render(<Account />);
  await screen.findByText('Die Kacheln und Vorschauen zeigen Beispieldaten.');
  fireEvent.click(screen.getByRole('button',{name:'Einkaufsliste',exact:true}));
  expect((await screen.findByRole('alert')).textContent).toBe('Die Daten konnten nicht geladen werden.');
  expect(screen.queryByText('14 Produkte')).toBeNull();
  fireEvent.click(screen.getByRole('button',{name:'Erneut versuchen'}));
  await screen.findByText('Deine persönliche Einkaufsliste ist leer.');
  expect(lists).toBe(2);
  expect(screen.queryByRole('alert')).toBeNull();
});

test.each(['502', 'ungültig', 'Timeout'])('QA-24 · %s und gültige Wiederholung', async failure => {
  let calls = 0;
  const logger = { log: vi.fn(), setState: vi.fn() };
  server.use(http.get('*/api/health', async () => {
    if (++calls === 1) {
      if (failure === 'Timeout') await delay(5100);
      if (failure === 'ungültig') return HttpResponse.json({status:42});
      if (failure === '502') return HttpResponse.json({status:'UP'}, {status:502});
    }
    await delay(80);
    return HttpResponse.json({status:'UP'});
  }));
  render(<LoggerProvider logger={logger}><Administration /></LoggerProvider>);
  await screen.findByText('Server nicht verfügbar', {}, {timeout: 6500});
  expect(calls).toBe(1);
  const retry = screen.getByRole('button',{name:'Erneut prüfen'});
  const back = screen.getByRole('button',{name:'Zurück zur Anmeldung'});
  fireEvent.click(retry);
  expect(retry.disabled).toBe(true);
  back.focus();
  await screen.findByText('Server bereit');
  expect(document.activeElement).toBe(back);
  expect(calls).toBe(2);
  if (failure !== 'ungültig') expect(logger.log.mock.calls).toEqual([
    ['ERROR', failure === '502' ? 'API_FAILURE' : 'API_TIMEOUT', expect.any(String)]
  ]);
}, 8500);

test('LOG-11 · StrictMode, Fehleridentität und Abbau', () => {
  const logger = { log: vi.fn(), setState: vi.fn() };
  const view = render(<React.StrictMode><LoggerProvider logger={logger}><div /></LoggerProvider></React.StrictMode>);
  const emit = error => window.dispatchEvent(new ErrorEvent('error', {error}));
  const first = new Error('synthetic');
  emit(first);
  emit(first);
  emit(new Error('synthetic'));
  window.dispatchEvent(new Event('unhandledrejection'));
  view.unmount();
  expect(logger.setState).toHaveBeenLastCalledWith(false,false);
  expect(logger.log.mock.calls).toEqual([['ERROR','UI_ERROR'],['ERROR','UI_ERROR'],['ERROR','UNHANDLED_REJECTION']]);
});

test('LOG-11 · Fehlergrenze gibt nur den Code aus', () => {
  const logger = { log: vi.fn(), setState: vi.fn() };
  const error = new Error('synthetic');
  function Broken() { throw error; }
  const view = render(<LoggerProvider logger={logger}><Broken /></LoggerProvider>, { onCaughtError() {} });
  expect(screen.getByRole('alert').textContent).toContain('nicht geladen');
  window.dispatchEvent(new ErrorEvent('error', {error}));
  expect(logger.log.mock.calls).toEqual([['ERROR','UI_ERROR']]);
  view.unmount();
});
