import {fireEvent, render, screen, waitFor} from '@testing-library/react-native';
import {Dashboard} from './Dashboard';
import type {CommunityModel} from './CommunityScreen';

test('Die beschriftete Glocke zeigt Hinweise des Kontos und prüft das Haushaltsziel erneut', async () => {
  const model = {getNotifications:jest.fn().mockResolvedValueOnce([{id:'n',kind:'REVIEW_OPEN_QUANTITIES',
    householdId:'old',createdAt:'2026-01-01T10:00:00Z'}]).mockResolvedValueOnce([]),
    getHousehold:jest.fn().mockResolvedValue(null)} as unknown as CommunityModel;
  await render(<Dashboard displayName="Alex" busy={false} onProfile={jest.fn()} onLogout={jest.fn()} community={model} />);
  await fireEvent.press(screen.getByRole('button',{name:'Benachrichtigungen'}));
  await screen.findByRole('header',{name:'Offene Mengen prüfen'});
  await fireEvent.press(screen.getByRole('button',{name:'Gemeinschaftsliste ansehen'}));
  expect(await screen.findByText('Das Ziel ist nicht mehr verfügbar.')).toBeVisible();
  expect(screen.queryByRole('button',{name:'Gemeinschaftsliste ansehen'})).toBeNull();
  await fireEvent.press(screen.getByRole('button',{name:'Hinweise aktualisieren'}));
  await waitFor(() => expect(screen.getByText('Du hast keine Hinweise.')).toBeVisible());
  await fireEvent.press(screen.getByRole('button',{name:'Zurück zur Übersicht'}));
  await screen.findByRole('header',{name:'Guten Morgen, Alex!'});
});
