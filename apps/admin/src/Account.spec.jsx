// @vitest-environment jsdom
import React from 'react';
import { afterEach, expect, test, vi } from 'vitest';
import { cleanup, fireEvent, render, screen } from '@testing-library/react';
import { Account } from './Account';

afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
});

test('Fehlende Bedingungen sperren die Anlage', async () => {
  const request = vi.fn().mockResolvedValueOnce(new Response(null,{status:401}))
    .mockResolvedValueOnce(new Response(null,{status:503}));
  vi.stubGlobal('fetch',request);
  render(<Account />);
  fireEvent.click(await screen.findByRole('button',{name:'Konto erstellen'}));
  await screen.findByRole('alert');
  expect(screen.queryByRole('button',{name:'Konto erstellen'})).toBeNull();
  expect(screen.queryByRole('checkbox')).toBeNull();
  expect(request.mock.calls.map(([,init]) => init.method)).toEqual(['GET','GET']);
});

test('Bestätigung ohne Antwort bietet die Anmeldung und sendet nicht automatisch erneut', async () => {
  const request = vi.fn().mockResolvedValueOnce(new Response(null,{status:401})).mockRejectedValueOnce(Error());
  vi.stubGlobal('fetch',request);
  render(<Account />);
  const submit = () => screen.getByRole('button',{name:'E-Mail bestätigen'});
  await screen.findByRole('heading',{name:'Anmelden'});
  fireEvent.click(submit());
  fireEvent.change(screen.getByLabelText('E-Mail-Adresse'), {target:{value:'test@example.invalid'}});
  fireEvent.change(screen.getByLabelText('Bestätigungscode'), {target:{value:'01234567'}});
  fireEvent.click(submit());
  expect((await screen.findByRole('alert')).textContent).toContain('ungewiss');
  fireEvent.click(screen.getByRole('button',{name:'Zur Anmeldung'}));
  expect(screen.queryByLabelText('Bestätigungscode')).toBeNull();
  expect(request).toHaveBeenCalledTimes(2);
});
