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
    discardTrip:jest.fn(), completeTrip: jest.fn()
  };
  const refresh = jest.fn().mockResolvedValue(undefined);
  await render(<ShoppingTrips home="home" model={model as unknown as CommunityModel} positions={[{...item,shares:[item,otherItem]}]}
    initialTrips={[trip,lisa]} refreshItems={refresh}>{()=>null}</ShoppingTrips>);
  return { model, refresh };
}

test('Fremde Karten sind schreibgeschützt und Leeren sendet die angezeigte Version',async()=>{
  const {model}=await setup({...mine,items:[ownLine]});
  expect(screen.getAllByRole('button',{name:/Entfernen aus dem Korb/})).toHaveLength(1);
  await press('Korb leeren');
  await press('Abbrechen');
  expect(model.discardTrip).not.toHaveBeenCalled();
  await press('Korb leeren');
  await press('Leeren bestätigen');
  expect(model.discardTrip).toHaveBeenCalledWith('home','alex',1);
});

test('Einkaufsabschluss erst nach Prüfung; Teilabschluss nach Antwortverlust mit gleicher Auswahl wiederholen', async () => {
  const { model, refresh } = await setup({ ...mine, items: [ownLine] });
  await press('Einkauf abschließen');
  await press('Abbrechen');
  expect(model.completeTrip).not.toHaveBeenCalled();
  await press('Einkauf abschließen');
  await fireEvent.changeText(screen.getByLabelText('Oliven für Alex (Glas)'), '0,5');
  model.completeTrip.mockRejectedValueOnce(Error('Verbindung unterbrochen')).mockResolvedValueOnce({ ...mine, status: 'COMPLETED' });
  await press('Fertig');
  await screen.findByText('Verbindung unterbrochen');
  await press('Fertig');
  await waitFor(()=>expect(refresh).toHaveBeenCalledTimes(1));
  await screen.findByText('Dein Einkauf ist abgeschlossen.');
  expect(model.completeTrip.mock.calls).toEqual(Array(2).fill(['home', mine.id, 1, [{itemId: item.id, quantity: 0.5}]]));
  expect(screen.getByText(/Im Korb von Lisa/)).toBeVisible();
});
