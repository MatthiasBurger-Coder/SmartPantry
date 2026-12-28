import { fireEvent, render, screen } from '@testing-library/react-native';
import type { PropsWithChildren } from 'react';

jest.mock('./LoggerProvider', () => ({
  LoggerProvider: ({ children }: PropsWithChildren) => children, useLogger: () => undefined
}));
jest.mock('react-native-safe-area-context', () => ({
  SafeAreaProvider: ({ children }: PropsWithChildren) => children,
  SafeAreaView: ({ children }: PropsWithChildren) => children
}));

test('Explizite Demo trennt das Konto und simuliert auch bei eingestellter API beide Antworten lokal', async () => {
  const demo = process.env.EXPO_PUBLIC_DEMO;
  const url = process.env.EXPO_PUBLIC_API_URL;
  const network = jest.spyOn(globalThis, 'fetch');
  try {
    process.env.EXPO_PUBLIC_DEMO = '1';
    process.env.EXPO_PUBLIC_API_URL = 'https://service.example.invalid';
    const { App } = require('./App') as typeof import('./App');
    await render(<App />);
    expect(await screen.findByText('Demo · Simulierte Serverantworten')).toBeVisible();
    expect(await screen.findByText('Server nicht verfügbar', {}, {timeout: 3000})).toBeVisible();
    await fireEvent.press(screen.getByRole('button', {name: 'Erneut prüfen'}));
    expect(await screen.findByText('Server bereit', {}, {timeout: 3000})).toBeVisible();
    expect(screen.queryByRole('button', {name: 'Anmelden'})).toBeNull();
    expect(network).not.toHaveBeenCalled();
  } finally {
    if (demo === undefined) delete process.env.EXPO_PUBLIC_DEMO;
    else process.env.EXPO_PUBLIC_DEMO = demo;
    if (url === undefined) delete process.env.EXPO_PUBLIC_API_URL;
    else process.env.EXPO_PUBLIC_API_URL = url;
    network.mockRestore();
  }
});
