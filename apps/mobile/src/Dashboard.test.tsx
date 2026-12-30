import { act, fireEvent, render, screen } from '@testing-library/react-native';
import { BackHandler, useWindowDimensions } from 'react-native';
import { Dashboard } from './Dashboard';

jest.mock('react-native/Libraries/Utilities/useWindowDimensions', () => ({ default: jest.fn() }));

const onLogout = jest.fn();
const onProfile = jest.fn();
const dashboard = <Dashboard displayName="Sam" busy={false} onLogout={onLogout} onProfile={onProfile} />;
const button = (name: string | RegExp) => screen.getByRole('button', { name });
const press = (name: string | RegExp) => fireEvent.press(button(name));

beforeEach(() => {
  jest.mocked(useWindowDimensions).mockReturnValue({ width: 390, height: 844, fontScale: 1, scale: 1 });
});
afterEach(() => jest.restoreAllMocks());

test.each([
  [390, 844, 1, 'row'],
  [320, 560, 1.5, 'column']
] as const)('B1 · Layout bei %i × %i und Schriftfaktor %f', async (width, height, fontScale, flexDirection) => {
  jest.mocked(useWindowDimensions).mockReturnValue({ width, height, fontScale, scale: 1 });
  await render(dashboard);
  for (const name of ['Bon hochladen', /14 Produkte/, /1 Aktiv/]) {
    expect(button(name).parent).toHaveStyle({ flexDirection });
  }
  for (const value of ['14 Produkte', '+3 neu heute', '7 erledigt · 14 offen', '12 Belege',
    'Zuletzt gestern hochgeladen', '142,30 € diesen Monat', '1 Aktiv', 'Familie Alex (3 Mitglieder)',
    'Zuletzt aktiv vor 2 Std.', 'System bereit', 'Benachrichtigungen aktiv', 'Profil & App konfiguriert',
    'Einkaufsliste (Vorschau)', 'Kassenbons (Letzte Belege)', 'Gestern, 17:24 Uhr', '24,15 €', '(12 Artikel)',
    '21. Okt, 11:15 Uhr', '18,30 €', '(7 Artikel)', '18. Okt, 14:02 Uhr', '32,85 €', '(15 Artikel)',
    '14. Okt, 09:40 Uhr', '12,10 €', '(4 Artikel)']) expect(screen.getByText(value)).toBeVisible();
  expect(screen.queryByRole('button', { name: 'Premium' })).toBeNull();
});

async function closeNotice(title: string) {
  expect(screen.getByRole('header', { name: title })).toBeVisible();
  expect(screen.getByText(/in der Demo/)).toHaveProp('accessibilityLiveRegion', 'polite');
  await press('Schließen');
  expect(screen.queryByText(/in der Demo/)).toBeNull();
}

test('B3 · Kacheln, Navigation und Vorschauen führen zum gleichen Ziel', async () => {
  await render(dashboard);
  const links = {
    Einkaufsliste: [/14 Produkte/, 'Einkaufsliste', '10 weitere Artikel auf der Liste', 'Zur Einkaufsliste'],
    Kassenbons: [/12 Belege/, 'Kassenbons', 'Alle Kassenbons'],
    Gemeinschaften: [/1 Aktiv/, 'Gemeinschaften'],
    Einstellungen: [/System bereit/]
  };
  for (const [title, entries] of Object.entries(links)) {
    for (const entry of entries) {
      await press(entry);
      await closeNotice(title);
    }
  }
  await press('Übersicht');
  expect(button('Übersicht')).toBeSelected();
});

test('B3 · Android-Zurück schließt zunächst Einstellungen, dann das Kontomenü', async () => {
  const handlers = jest.spyOn(BackHandler, 'addEventListener');
  const back = () => act(() => {
    expect(handlers.mock.calls.at(-1)![1]({ type: 'hardwareBackPress', timeStamp: Date.now() })).toBe(true);
  });
  await render(dashboard);
  await press('Benutzerkonto');
  await press('Einstellungen');
  expect(screen.getByRole('header', { name: 'Einstellungen' })).toBeVisible();
  expect(screen.queryByText('Mein Profil')).toBeNull();
  await back();
  expect(button('Einstellungen')).toBeVisible();
  await back();
  expect(button('Benutzerkonto')).toBeVisible();
  expect(screen.queryByText('Mein Profil')).toBeNull();
});

test('B4 · Acht Demoaktionen und lokale Auswahl ändern weder Konto noch Summen', async () => {
  const request = jest.spyOn(globalThis, 'fetch');
  await render(dashboard);
  for (const name of [/Milch/, /Brot/, /Äpfel/, /Eier/]) {
    const box = screen.getByRole('checkbox', { name });
    await fireEvent.press(box);
    expect(box).toBeChecked();
    await fireEvent.press(box);
    expect(box).not.toBeChecked();
  }
  await fireEvent.press(screen.getByRole('checkbox', { name: /Milch/ }));
  for (const title of ['Bon hochladen', 'Artikel hinzufügen', 'Benachrichtigungen', 'REWE', 'ALDI Süd', 'EDEKA', 'Lidl']) {
    await press(new RegExp('^' + title));
    await closeNotice(title);
  }
  await fireEvent(screen.getByLabelText('Suche in Einkaufsliste & Kassenbons'), 'submitEditing');
  await closeNotice('Suche');
  expect(screen.getByRole('checkbox', { name: /Milch/ })).toBeChecked();
  expect(screen.getByText('14 Produkte')).toBeVisible();
  expect(request).not.toHaveBeenCalled();
  expect(onLogout).not.toHaveBeenCalled();
  expect(onProfile).not.toHaveBeenCalled();
  await screen.unmount();
  await render(dashboard);
  for (const box of screen.getAllByRole('checkbox')) expect(box).not.toBeChecked();
});

const empty = { shopping: { total: 0, today: 0, shared: 0, preview: [] }, household: null, notifications: 0 };
function live(getOverview: jest.Mock) {
  const community = { getOverview } as unknown as import('./CommunityScreen').CommunityModel;
  return render(<Dashboard displayName="Sam" busy={false} onLogout={onLogout} onProfile={onProfile} community={community} />);
}

test('Die Übersicht aktualisiert persönliche Artikel, Haushalt und Hinweise ohne Beispieldaten', async () => {
  jest.useFakeTimers();
  try {
    const load = jest.fn().mockResolvedValueOnce(empty).mockResolvedValueOnce({
      shopping: { total: 1, today: 1, shared: 1, preview: [{ id: 'a', name: 'Kaffee', quantity: 2, unit: 'kg', shared: true }] },
      household: { name: 'Wohnung', members: 2, role: 'MEMBER' }, notifications: 1
    });
    await live(load);
    for (const text of ['0 Produkte', 'Deine private Liste ist leer.', 'Kein Haushalt', '0 Hinweise', 'Noch nicht verfügbar'])
      expect(screen.getByText(text)).toBeVisible();
    for (const text of ['14 Produkte', '12 Belege', 'Premium', 'System bereit'])
      expect(screen.queryByText(text)).toBeNull();
    expect(screen.queryByText('Einkaufsliste (Vorschau)')).toBeNull();
    expect(screen.queryByRole('checkbox')).toBeNull();
    await act(async () => { jest.advanceTimersByTime(10000); });
    for (const text of ['1 Produkt', '+1 neu heute', '0 privat · 1 geteilt', 'Kaffee', '2 kg', 'Gemeinschaftsliste', 'Wohnung', '2 Mitglieder', '1 Hinweis'])
      expect(screen.getByText(text)).toBeVisible();
    expect(screen.queryByText('Deine private Liste ist leer.')).toBeNull();
  } finally { jest.useRealTimers(); }
});

test('Ladefehler erscheinen nicht als leere Liste', async () => {
  await live(jest.fn().mockRejectedValueOnce(new Error()).mockResolvedValueOnce(empty));
  expect(screen.queryByText('0 Produkte')).toBeNull();
  await press('Erneut versuchen');
  expect(screen.getByText('0 Produkte')).toBeVisible();
});
