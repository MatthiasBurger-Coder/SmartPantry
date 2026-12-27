import contract from '../../../contracts/openapi.json';
import { act, fireEvent, render, screen } from '@testing-library/react-native';
import { isBackendReady } from '@smartpantry/api';
import { Connection } from './Connection';
import { backendRequest } from './backend';

const local = 'http://127.0.0.1:28080';
const up = () => new Response(JSON.stringify(contract.paths['/api/health'].get.responses[200].content['application/json'].example));

afterEach(() => { jest.useRealTimers(); });

test.each([local, 'https://api.example.invalid'])('Android ruft %s direkt auf', async origin => {
  const transport = jest.fn().mockResolvedValue(up());
  const request = backendRequest(origin + '/', transport);
  expect(await isBackendReady(request)).toBe(true);
  expect(transport).toHaveBeenCalledWith(origin + '/api/health',
    expect.objectContaining({ cache: 'no-store', signal: expect.any(AbortSignal) }));
});

test('eine ungültige Basis ist sichtbar und löst keine Anfrage aus', async () => {
  const transport = jest.fn();
  for (const base of [undefined, '', '/api', 'ftp://example.invalid', 'http://example.invalid',
    'http://127.0.0.1.example.invalid', 'https://user@example.invalid', 'https://example.invalid/api',
    'https://example.invalid?x=1', 'https://example.invalid#x', 'https://example.invalid:99999']) {
    expect(backendRequest(base, transport)).toBeUndefined();
  }
  const invalid = backendRequest(local, transport, false);
  expect(invalid).toBeUndefined();
  await render(<Connection request={invalid} />);
  expect(screen.getByText('Serveradresse fehlt oder ist ungültig')).toBeVisible();
  expect(screen.queryByRole('button')).toBeNull();
  expect(transport).not.toHaveBeenCalled();
});

test('nach Timeout und HTML bleibt ein verspäteter Erfolg wirkungslos', async () => {
  jest.useFakeTimers();
  const late = Promise.withResolvers<Response>();
  const transport = jest.fn().mockReturnValueOnce(late.promise)
    .mockResolvedValueOnce(new Response('<html>')).mockResolvedValueOnce(up());
  await render(<Connection request={backendRequest(local, transport)} />);
  await act(() => { jest.advanceTimersByTime(4999); });
  expect(transport.mock.calls[0][1].signal.aborted).toBe(false);
  expect(screen.getByRole('button')).toBeDisabled();
  await act(() => { jest.advanceTimersByTime(1); });
  expect(transport.mock.calls[0][1].signal.aborted).toBe(true);
  expect(screen.getByText('Server nicht verfügbar')).toBeVisible();
  await fireEvent.press(screen.getByRole('button'));
  await act(() => late.resolve(up()));
  expect(screen.getByText('Server nicht verfügbar')).toBeVisible();
  await fireEvent.press(screen.getByRole('button'));
  expect(screen.getByText('Server bereit')).toBeVisible();
  expect(transport).toHaveBeenCalledTimes(3);
});

test.each([[502,'{"status":"UP"}'], [503,'{"status":"UP"}'], [200,'{"status":"DOWN"}'],
  [200,'{"status":42}'], [200,'<html>']] as const)('QA-24 · %s %s und genau eine Wiederholung', async (status, data) => {
  const transport = jest.fn().mockResolvedValueOnce(new Response(data,{status})).mockResolvedValueOnce(up());
  await render(<Connection request={backendRequest(local,transport)} />);
  expect(screen.getByText('Server nicht verfügbar')).toBeVisible();
  await fireEvent.press(screen.getByRole('button'));
  expect(screen.getByText('Server bereit')).toBeVisible();
  expect(transport).toHaveBeenCalledTimes(2);
});

import { businessFetch } from '@smartpantry/api';

test('LOG-11 · native Zeitüberschreitung erhält genau eine Korrelations-ID', async () => {
  jest.useFakeTimers();
  const raw = jest.fn().mockImplementationOnce(() => new Promise(() => {})).mockResolvedValueOnce(up());
  const ids = ['aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa','bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb'];
  const report = jest.fn();
  const request = businessFetch(backendRequest(local,raw)!, () => ids[raw.mock.calls.length], report);
  await render(<Connection request={request} />);
  await act(() => { jest.advanceTimersByTime(5000); });
  await fireEvent.press(screen.getByRole('button'));
  expect(screen.getByText('Server bereit')).toBeVisible();
  expect(raw.mock.calls.map(([,init]) => init.headers.get('X-Correlation-ID'))).toEqual(ids);
  expect(report.mock.calls).toEqual([['API_TIMEOUT',ids[0]]]);
});
