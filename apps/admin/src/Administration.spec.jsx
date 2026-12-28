// @vitest-environment jsdom
import React from 'react';
import { afterEach, expect, test, vi } from 'vitest';
import { act, cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react';
import { Administration } from './Administration';

afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
});

test.each([true, false])('QA-22-1 · ausstehende Prüfung, Erfolg=%s', async ready => {
  const pending = Promise.withResolvers();
  vi.stubGlobal('fetch', vi.fn(() => pending.promise));
  render(<Administration />);
  const status = screen.getByRole('status');
  const retry = screen.getByRole('button', { name: 'Erneut prüfen' });
  const back = screen.getByRole('button', { name: 'Zurück zur Anmeldung' });
  back.focus();
  expect(document.activeElement).toBe(back);
  expect(status.textContent).toBe('Prüfe Verbindung …');
  expect(retry.disabled).toBe(true);
  pending.resolve(Response.json({ status: ready ? 'UP' : 'DOWN' }));
  await waitFor(() => expect(status.textContent).toBe(ready ? 'Server bereit' : 'Server nicht verfügbar'));
  expect(retry.disabled).toBe(false);
  expect(document.activeElement).toBe(back);
});

test('QA-22-2 · nach Netzfehler genau eine manuelle Wiederholung', async () => {
  const request = vi.fn().mockRejectedValueOnce(new Error('offline'))
    .mockResolvedValueOnce(Response.json({ status: 'UP' }));
  vi.stubGlobal('fetch', request);
  render(<Administration />);
  await screen.findByText('Server nicht verfügbar');
  expect(request).toHaveBeenCalledTimes(1);
  fireEvent.click(screen.getByRole('button', { name: 'Erneut prüfen' }));
  await screen.findByText('Server bereit');
  expect(screen.queryByText('Server nicht verfügbar')).toBeNull();
  expect(request).toHaveBeenCalledTimes(2);
});

test.each([false, true])('QA-34 · Fokus nach fehlgeschlagener Wiederholung, neues Ziel=%s', async moved => {
  const pending = Promise.withResolvers();
  vi.stubGlobal('fetch', vi.fn().mockResolvedValueOnce(Response.json({ status: 'UP' }))
    .mockReturnValueOnce(pending.promise));
  render(<><Administration /><a href="#hilfe">Hilfe</a></>);
  await screen.findByText('Server bereit');
  const retry = screen.getByRole('button', { name: 'Erneut prüfen' });
  const help = screen.getByRole('link', { name: 'Hilfe' });
  retry.focus();
  fireEvent.click(retry);
  expect(retry.disabled).toBe(true);
  if (moved) help.focus();
  else retry.blur();
  expect(document.activeElement).toBe(moved ? help : document.body);

  // Der Status erscheint vor dem Effekt, der den Fokus wiederherstellt.
  await act(async () => { pending.reject(new Error('offline')); });
  expect(screen.getByRole('status').textContent).toBe('Server nicht verfügbar');
  expect(retry.disabled).toBe(false);
  expect(document.activeElement).toBe(moved ? help : retry);
});
