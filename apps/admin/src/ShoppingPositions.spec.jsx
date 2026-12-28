// @vitest-environment jsdom
import React from 'react';
import {afterEach, expect, test, vi} from 'vitest';
import {cleanup, fireEvent, render, screen, within} from '@testing-library/react';
import {ShoppingLists} from './ShoppingLists';
import {ShoppingPositions} from './ShoppingPositions';

afterEach(cleanup);
const home = {id:'h',name:'Zuhause',role:'MEMBER'};
const privateGlass = {id:'mine',name:'Glas',unit:'Stück',quantity:1,privateNote:'Nur privat'};
const existing = {id:'p',name:'Glas',unit:'Stück',quantity:1,
  shares:[{id:'foreign',name:'Glas',unit:'Stück',quantity:1,recipient:'MEMBER',ownerName:'Alex'}]};
const button = name => screen.getByRole('button',{name,exact:true});

test('F06 · gemischte Position schützt fremde Anteile und lässt Mitglieder den Bedarf für alle ändern', async () => {
  const model = {setOwnOpenQuantity:vi.fn(),removeShoppingPosition:vi.fn()};
  const row = {...existing,quantity:2,shares:[existing.shares[0],
    {...existing.shares[0],id:'all',recipient:'ALL',ownerName:null}]};
  const panel = admin => <ShoppingPositions model={model} admin={admin} homeId="h" positions={[row]} reload={vi.fn()} />;
  const view = render(panel(false));
  fireEvent.click(view.container.querySelector('summary'));
  expect(screen.queryByRole('button',{name:'Offene Menge für Alex ändern'})).toBeNull();
  expect(screen.queryByRole('button',{name:'Position entfernen'})).toBeNull();
  fireEvent.click(button('Offene Menge für alle ändern'));
  fireEvent.change(screen.getByLabelText('Neue offene Menge'),{target:{value:'0'}});
  fireEvent.click(button('Änderung speichern'));
  await vi.waitFor(() => expect(model.setOwnOpenQuantity).toHaveBeenCalledWith('h','all',0,undefined));
  await vi.waitFor(() => expect(screen.queryByRole('button',{name:'Änderung speichern'})).toBeNull());
  view.rerender(panel(true));
  fireEvent.click(button('Offene Menge für Alex ändern'));
  fireEvent.click(button('Abbrechen'));
  fireEvent.click(button('Position entfernen'));
  fireEvent.click(button('Entfernen bestätigen'));
  await vi.waitFor(() => expect(model.removeShoppingPosition).toHaveBeenCalledWith('h','p'));
});

test('F06/07 · Verschieben mit passender Position bleibt bis zur Entscheidung folgenlos', async () => {
  const conflict = Object.assign(new Error('Passender Artikel vorhanden'),{code:'MATCH_FOUND',status:409});
  const model = {getHousehold:vi.fn().mockResolvedValue(home),getShoppingPositions:vi.fn().mockResolvedValue([existing]),
    shareItem:vi.fn().mockRejectedValueOnce(conflict).mockRejectedValueOnce(conflict).mockResolvedValue(undefined),
    getPrivateItems:vi.fn().mockResolvedValue([{...privateGlass,householdId:home.id,householdName:home.name}])};
  const setItems = vi.fn();
  render(<ShoppingLists model={model} items={[privateGlass]} setItems={setItems} />);
  const begin = async () => {
    fireEvent.click(await screen.findByRole('button',{name:'Auf die Gemeinschaftsliste verschieben'}));
    fireEvent.click(button('Verschieben bestätigen'));
    return screen.findByRole('region',{name:'Passenden Artikel auswählen'});
  };
  fireEvent.click(within(await begin()).getByRole('button',{name:'Abbrechen'}));
  expect(setItems).not.toHaveBeenCalled();
  expect(screen.getByText('Private Notiz: Nur privat')).toBeTruthy();
  fireEvent.click(within(await begin()).getByRole('button',{name:'Separat hinzufügen'}));
  await screen.findByText('Der Artikel wurde geteilt.');
  expect(model.shareItem).toHaveBeenLastCalledWith('h','mine',{placement:'SEPARATE'});
  expect(setItems).toHaveBeenCalledTimes(1);
});

test('F07 · Rücknahme verwendet beim Wiederholen dieselbe Absicht', async () => {
  const saved = {...privateGlass,householdId:home.id,householdName:home.name};
  const intent = vi.fn().mockRejectedValueOnce(new Error('Antwort fehlt')).mockResolvedValue(undefined);
  const model = {getHousehold:vi.fn().mockResolvedValue(home),withdrawal:vi.fn().mockReturnValue(intent),
    getPrivateItems:vi.fn().mockResolvedValue([privateGlass]),getShoppingPositions:vi.fn().mockResolvedValue([existing])};
  render(<ShoppingLists model={model} items={[saved]} setItems={vi.fn()} />);
  fireEvent.click(await screen.findByRole('button',{name:'Zurück auf meine private Liste'}));
  fireEvent.click(button('Verschieben bestätigen'));
  await screen.findByRole('alert');
  fireEvent.click(button('Verschieben bestätigen'));
  await screen.findByText('Offener Anteil privat übernommen.');
  expect(model.withdrawal).toHaveBeenCalledTimes(1);
  expect(intent).toHaveBeenCalledTimes(2);
});
