import { fireEvent, render, screen } from '@testing-library/react-native';
import { Account } from './Account';

jest.mock('expo-network', () => ({ addNetworkStateListener: () => ({ remove: jest.fn() }) }));
jest.mock('expo-secure-store', () => ({
  getItemAsync: async () => null, setItemAsync: jest.fn(), deleteItemAsync: jest.fn()
}));
jest.mock('expo-crypto', () => ({ randomUUID: () => 'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa' }));

const press = async (name: string) => fireEvent.press(await screen.findByRole('button', { name }));
const fill = async (name: string, value: string) => fireEvent.changeText(screen.getByLabelText(name), value);

test('Ohne Zustimmung bleibt die Registrierung lokal', async () => {
  const request = jest.fn().mockResolvedValue(new Response(JSON.stringify({version:'A',text:'Test'})));
  await render(<Account request={request} diagnose={jest.fn()} />);
  await press('Konto erstellen');
  expect(screen.getByRole('checkbox')).not.toBeChecked();
  expect(screen.getByLabelText('Passwort')).toHaveProp('secureTextEntry', true);
  await press('Konto erstellen');
  expect(screen.getByText('Bitte stimme den Bedingungen zu.')).toHaveProp('accessibilityLiveRegion','polite');
  expect(request).toHaveBeenCalledTimes(1);
});

test('Übernahme eines Codes mit führender Null nach Neustart', async () => {
  const request = jest.fn().mockResolvedValue(new Response(null, {status:204}));
  await render(<Account request={request} diagnose={jest.fn()} />);
  await press('E-Mail bestätigen');
  await fill('E-Mail-Adresse','test@example.invalid');
  await fill('Bestätigungscode','01234567');
  await press('E-Mail bestätigen');
  expect(JSON.parse(request.mock.calls[0][1].body).code.startsWith('0')).toBe(true);
  expect(await screen.findByText(/E-Mail bestätigt/)).toBeVisible();
  expect(screen.queryByLabelText('Bestätigungscode')).toBeNull();
});
