// @vitest-environment jsdom
import React from 'react';
import { afterEach, expect, test, vi } from 'vitest';
import { cleanup, fireEvent, render, screen } from '@testing-library/react';
import { ShoppingTrips } from './ShoppingTrips';
import { HouseholdDissolution } from './HouseholdDissolution';

afterEach(cleanup);
const button = name => screen.getByRole('button',{name,exact:true});
const items = [
  {id:'alex-glass',name:'Glas',unit:'Stück',quantity:1,ownerName:'Alex'},
  {id:'lisa-glass',name:'Glas',unit:'Stück',quantity:1,ownerName:'Lisa'}
];
const mine = {id:'a',mine:true,shopperName:'Alex',items:[],version:1};
const glass = {itemId:'lisa-glass',name:'Glas',unit:'Stück',quantity:1,ownerName:'Lisa'};
const other = {id:'b',mine:false,shopperName:'Lisa',version:2,items:[{...glass,itemId:'bread',name:'Brot'}]};

test('F18–22 · Alex ordnet Lisa ein Glas zu, korrigiert oder schließt erst nach Prüfung seinen Einkauf ab', async () => {
  const updated = {...mine,version:2,items:[glass]};
  const model = {getShoppingTrips:vi.fn().mockResolvedValue([mine,other]),
    setTripQuantity:vi.fn().mockResolvedValue(updated), completeTrip:vi.fn().mockResolvedValue({...mine,status:'COMPLETED'})};
  const refreshLists = vi.fn().mockResolvedValue(undefined);
  render(<ShoppingTrips model={model} householdId="home" items={items} refreshLists={refreshLists} />);
  const choice = await screen.findByRole('combobox',{name:'Artikel und Empfänger'});
  fireEvent.change(choice,{target:{value:'lisa-glass'}});
  fireEvent.click(button('Menge im Korb speichern'));
  await screen.findByText('Menge im eigenen Einkauf gespeichert.');
  expect(model.setTripQuantity).toHaveBeenCalledWith('home','a','lisa-glass',1,1);
  model.setTripQuantity.mockResolvedValueOnce({...updated,notice:'ALREADY_MARKED'});
  fireEvent.click(button('Menge im Korb speichern'));
  await screen.findByText('Diese Menge ist bereits in deinem Korb.');
  expect(model.setTripQuantity).toHaveBeenLastCalledWith('home','a','lisa-glass',1,2);
  expect(screen.getByText('Brot · 1 Stück für Lisa · von Lisa abgehakt')).toBeTruthy();
  fireEvent.click(button('Einkauf abschließen'));
  await screen.findByRole('group',{name:'Auswahl prüfen'});
  fireEvent.click(button('Abbrechen'));
  expect(model.completeTrip).not.toHaveBeenCalled();
  fireEvent.click(button('Einkauf abschließen'));
  fireEvent.change(screen.getByLabelText('Gekaufte Menge · Glas für Lisa'),{target:{value:'0.5'}});
  fireEvent.click(button('Fertig'));
  await screen.findByText('Dein Einkauf ist abgeschlossen.');
  expect(model.completeTrip).toHaveBeenCalledWith('home','a',2,[{itemId:'lisa-glass',quantity:0.5}]);
  expect(refreshLists).toHaveBeenCalledOnce();
  expect(screen.getByText('Brot · 1 Stück für Lisa · von Lisa abgehakt')).toBeTruthy();
});

test('F22 · ein Konflikt lädt den fremden Haken und verhindert eine erneute Doppelzuordnung', async () => {
  const conflict = Object.assign(new Error('Die Menge ist bereits belegt.'),{status:409});
  const model = {getShoppingTrips:vi.fn().mockResolvedValueOnce([mine,other])
    .mockResolvedValueOnce([mine,{...other,items:[glass]}]), setTripQuantity:vi.fn().mockRejectedValue(conflict)};
  render(<ShoppingTrips model={model} householdId="home" items={items} refreshLists={vi.fn()} />);
  const choose = async () => fireEvent.change(await screen.findByRole('combobox'),{target:{value:'lisa-glass'}});
  await choose();
  fireEvent.click(button('Menge im Korb speichern'));
  await screen.findByText('Glas · 1 Stück für Lisa · von Lisa abgehakt');
  await choose();
  expect(screen.getByText('Lisa hat 1 Stück im Korb.')).toBeTruthy();
  expect(screen.queryByRole('button',{name:'Menge im Korb speichern'})).toBeNull();
  expect(model.setTripQuantity).toHaveBeenCalledTimes(1);
});

test('F24 · Auflösung erst für geprüfte Folgen ohne Haken, Abbruch erhält den Haushalt', async () => {
  const preview = {id:'h',name:'Zuhause',memberCount:2,personalItemCount:3,commonItemCount:1,
    reservationCount:0,version:'v2'};
  const model = {dissolutionPreview:vi.fn().mockResolvedValueOnce({...preview,reservationCount:1,version:'v1'})
    .mockResolvedValue(preview),dissolveHousehold:vi.fn().mockResolvedValue(undefined)};
  const done = vi.fn();
  render(<HouseholdDissolution model={model} onDissolve={done} onSharedList={vi.fn()} />);
  fireEvent.click(button('Haushalt auflösen'));
  await screen.findByText(/Abgehakte Anteile in offenen Einkäufen: 1/);
  expect(screen.queryByRole('button',{name:'Auflösung bestätigen'})).toBeNull();
  fireEvent.click(button('Abbrechen'));
  expect(model.dissolveHousehold).not.toHaveBeenCalled();
  fireEvent.click(button('Haushalt auflösen'));
  fireEvent.click(await screen.findByRole('button',{name:'Auflösung bestätigen'}));
  await vi.waitFor(() => expect(done).toHaveBeenCalledOnce());
  expect(model.dissolveHousehold).toHaveBeenCalledWith(preview);
});
