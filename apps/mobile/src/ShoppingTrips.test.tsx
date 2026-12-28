import { fireEvent, render, screen, waitFor } from '@testing-library/react-native';
import type { SharedItem, ShoppingTrip } from '@smartpantry/api';
import type { CommunityModel } from './CommunityScreen';
import { ShoppingTrips } from './ShoppingTrips';

const item: SharedItem = { id: 'my-glass', name: 'Oliven', quantity: 2, unit: 'Glas', recipient: 'SELF', ownerName: 'Alex' };
const otherItem: SharedItem = { ...item, id: 'other-glass', ownerName: 'Lisa', recipient: 'MEMBER' };
const mine: ShoppingTrip = { id: 'alex', shopperName: 'Alex', mine: true, version: 1, items: [], status: 'OPEN' };
const lisa: ShoppingTrip = { ...mine, mine: false, id: 'lisa', shopperName: 'Lisa', items: [
  { itemId: otherItem.id, quantity: 1, unit: 'Glas', name: 'Oliven', ownerName: 'Lisa' }
] };
const ownLine = { itemId: item.id, name: item.name, quantity: 2, ownerName: 'Alex', unit: 'Glas' };
const press = async (label: string) => fireEvent.press(await screen.findByRole('button', { name: label }));
async function setup(trip = mine) {
  const model = {
    getShoppingTrips: jest.fn().mockResolvedValue([trip, lisa]),
    setTripQuantity: jest.fn(), completeTrip: jest.fn()
  };
  const refresh = jest.fn().mockResolvedValue(undefined);
  await render(<ShoppingTrips home="home" model={model as unknown as CommunityModel} items={[item, otherItem]} refreshItems={refresh} />);
  await press('Einkäufe öffnen');
  await screen.findByText('Einkauf von Lisa');
  return { model, refresh };
}

test('Empfänger getrennt wählen, fremden Korb anzeigen und die eigene Teilmenge korrigieren', async () => {
  const { model } = await setup();
  await screen.findByText('Oliven für Lisa · 1 Glas im Korb von Lisa');
  await press('Oliven für Lisa auswählen');
  await screen.findByText('Für deinen Korb verfügbar: 1 Glas');
  await press('Oliven für Alex auswählen');
  const updated = { ...mine, version: 2, items: [ownLine] };
  model.setTripQuantity.mockResolvedValueOnce(updated);
  await fireEvent.changeText(screen.getByLabelText('Menge im Korb · Oliven für Alex'), '2');
  await press('Menge speichern');
  await screen.findByText('Oliven für Alex · 2 Glas in meinem Korb');
  expect(model.setTripQuantity).toHaveBeenCalledWith('home', mine.id, item.id, 2, 1);
  await press('Oliven für Alex auswählen');
  model.setTripQuantity.mockResolvedValueOnce({ ...updated, notice: 'ALREADY_MARKED' });
  await press('Menge speichern');
  await screen.findByText('Diese Menge ist bereits in deinem Korb.');
  await press('Oliven für Alex auswählen');
  await fireEvent.changeText(screen.getByLabelText('Menge im Korb · Oliven für Alex'), '0');
  model.setTripQuantity.mockResolvedValueOnce({ ...mine, version: 3 });
  await press('Menge speichern');
  await screen.findByText('Haken zurückgenommen.');
  expect(model.setTripQuantity).toHaveBeenLastCalledWith('home', mine.id, item.id, 0, 2);
});

test('Einkaufsabschluss erst nach Prüfung; Teilabschluss nach Antwortverlust mit gleicher Auswahl wiederholen', async () => {
  const { model, refresh } = await setup({ ...mine, items: [ownLine] });
  await press('Einkauf abschließen');
  await press('Abbrechen');
  expect(model.completeTrip).not.toHaveBeenCalled();
  await press('Einkauf abschließen');
  await fireEvent.changeText(screen.getByLabelText('Gekaufte Menge · Oliven für Alex'), '0,5');
  model.completeTrip.mockRejectedValueOnce(Error('Verbindung unterbrochen')).mockResolvedValueOnce({ ...mine, status: 'COMPLETED' });
  await press('Fertig');
  await screen.findByText('Verbindung unterbrochen');
  await press('Fertig');
  await screen.findByText('Dein Einkauf ist abgeschlossen.');
  expect(model.completeTrip.mock.calls).toEqual(Array(2).fill(['home', mine.id, 1, [{itemId: item.id, quantity: 0.5}]]));
  expect(refresh).toHaveBeenCalledTimes(2);
  await screen.findByText('Oliven für Lisa · 1 Glas im Korb von Lisa');
});

test('Parallele Belegung lädt den fremden Korb und die verfügbaren Mengen neu', async () => {
  const { model } = await setup();
  await press('Oliven für Alex auswählen');
  model.setTripQuantity.mockRejectedValueOnce(Object.assign(Error('Menge ist bereits belegt.'), { status: 409 }));
  model.getShoppingTrips.mockResolvedValueOnce([mine, { ...lisa, items: [ownLine] }]);
  await press('Menge speichern');
  await screen.findByText('Menge ist bereits belegt.');
  await waitFor(() => expect(screen.getByText('Oliven für Alex · 2 Glas im Korb von Lisa')).toBeVisible());
  await press('Oliven für Alex auswählen');
  await screen.findByText('Für deinen Korb verfügbar: 0 Glas');
});
