import { render, screen } from '@testing-library/react-native';
import { AppState, Text } from 'react-native';
import { BufferedLogger } from '@smartpantry/logging';
import { LoggerProvider } from './LoggerProvider';

const mockRemove = jest.fn();
jest.mock('expo-network', () => ({
  addNetworkStateListener: () => ({ remove: mockRemove }),
  getNetworkStateAsync: async () => ({ isConnected: false })
}));
jest.mock('expo-sqlite', () => ({ openDatabaseAsync: async () => { throw Error('offline'); } }));
jest.mock('expo-crypto', () => ({ randomUUID: () => 'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa' }));
jest.mock('./runtimeErrors', () => ({ subscribeErrors: () => mockRemove }));

test('LOG-11 · native Fehlergrenze ist erreichbar, auch nach erneutem Mount', async () => {
  const remove = jest.fn();
  const app = jest.spyOn(AppState, 'addEventListener').mockReturnValue({remove});
  const log = jest.spyOn(BufferedLogger.prototype, 'log').mockImplementation(() => {});
  const output = jest.spyOn(console,'error').mockImplementation(() => {});
  try {
    const first = await render(<LoggerProvider><Text>OK</Text></LoggerProvider>);
    await first.unmount();
    const error = Error('synthetic');
    function Broken(): never { throw error; }
    const second = await render(<LoggerProvider><Broken /></LoggerProvider>);
    expect(screen.getByRole('alert')).toBeVisible();
    expect(log.mock.calls).toEqual([['ERROR','UI_ERROR']]);
    await second.unmount();
    expect(mockRemove).toHaveBeenCalledTimes(4);
    expect(remove).toHaveBeenCalledTimes(2);
  } finally {
    output.mockRestore();
    app.mockRestore();
    log.mockRestore();
  }
});
