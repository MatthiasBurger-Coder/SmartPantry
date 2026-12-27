// @vitest-environment jsdom
import React from 'react';
import { afterAll, afterEach, beforeAll, expect, test, vi } from 'vitest';
import { cleanup, fireEvent, render, screen } from '@testing-library/react';
import { http, HttpResponse, delay } from 'msw';
import { setupServer } from 'msw/node';
import { Administration } from './Administration';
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

test.each(['502', 'ungültig', 'Timeout'])('QA-24 · %s und gültige Wiederholung', async failure => {
  let calls = 0;
  const logger = { log: vi.fn(), setState: vi.fn() };
  server.use(http.get('*/api/health', async () => {
    if (++calls === 1) {
      if (failure === 'Timeout') await delay(5100);
      if (failure === 'ungültig') return HttpResponse.json({status:42});
      if (failure === '502') return HttpResponse.json({status:'UP'}, {status:502});
    }
    return HttpResponse.json({status:'UP'});
  }));
  render(<LoggerProvider logger={logger}><Administration /></LoggerProvider>);
  await screen.findByText('Server nicht verfügbar', {}, {timeout: 6500});
  expect(calls).toBe(1);
  fireEvent.click(screen.getByRole('button'));
  await screen.findByText('Server bereit');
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
