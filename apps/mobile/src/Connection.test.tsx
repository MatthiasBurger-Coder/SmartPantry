import { act, fireEvent, render, screen } from '@testing-library/react-native';
import { Connection } from './Connection';

const button = () => screen.getByRole('button', { name: 'Erneut prüfen' });
const up = () => new Response('{"status":"UP"}', { status: 201 });

afterEach(() => { jest.useRealTimers(); });

test('Fehler → laufend → Erfolg, ohne parallele Anfragen', async () => {
  jest.useFakeTimers();
  const first = Promise.withResolvers<Response>();
  const retry = Promise.withResolvers<Response>();
  const request = jest.fn().mockReturnValueOnce(first.promise).mockReturnValueOnce(retry.promise);
  await render(<Connection request={request} />);
  expect(screen.getByText('Prüfe Verbindung …')).toHaveProp('accessibilityLiveRegion', 'polite');
  expect(button()).toBeDisabled();
  await fireEvent.press(button());
  expect(request).toHaveBeenCalledTimes(1);
  await act(() => first.resolve(new Response('{"status":"UP"}', { status: 503 })));
  expect(screen.getByText('Server nicht verfügbar')).toBeVisible();
  expect(button()).toBeEnabled();
  await fireEvent.press(button());
  await fireEvent.press(button());
  expect(request).toHaveBeenCalledTimes(2);
  expect(button()).toBeDisabled();
  expect(screen.getByText('Prüfe Verbindung …')).toBeVisible();
  await act(() => retry.resolve(up()));
  expect(screen.getByText('Server bereit')).toBeVisible();
  expect(button()).toBeEnabled();
});

test.each([
  ['DOWN', async () => new Response('{"status":"DOWN"}')],
  ['kein Status', async () => new Response('{}')],
  ['ungültiges JSON', async () => new Response('<html>')],
  ['Netzfehler', async () => { throw new Error('offline'); }]
] as const)('Fehler bei %s', async (_, request) => {
  await render(<Connection request={request} />);
  expect(screen.getByText('Server nicht verfügbar')).toBeVisible();
  expect(button()).toBeEnabled();
});

test('Timeout nach fünf Sekunden, alte Antwort überschreibt den Erfolg nicht', async () => {
  jest.useFakeTimers();
  const late = Promise.withResolvers<Response>();
  const request = jest.fn().mockReturnValueOnce(late.promise).mockResolvedValueOnce(up());
  await render(<Connection request={request} />);
  await act(() => { jest.advanceTimersByTime(4999); });
  expect(button()).toBeDisabled();
  await act(() => { jest.advanceTimersByTime(1); });
  expect(request.mock.calls[0][1].signal.aborted).toBe(true);
  expect(screen.getByText('Server nicht verfügbar')).toBeVisible();
  await fireEvent.press(button());
  expect(screen.getByText('Server bereit')).toBeVisible();
  await act(() => late.resolve(new Response('{}')));
  expect(screen.getByText('Server bereit')).toBeVisible();
  expect(request).toHaveBeenCalledTimes(2);
});
