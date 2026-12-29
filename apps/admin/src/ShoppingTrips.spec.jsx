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

test('F24 · Entscheidung für einen fremden Einkauf bleibt bis zur Auflösung ein Entwurf', async () => {
  const preview = {id:'h',name:'Zuhause',memberCount:2,personalItemCount:3,commonItemCount:1,
    reservationCount:1,version:'v2',trips:[{id:'trip',version:2,shopperName:'Lisa',
      items:[{itemId:'glass',name:'Glas',unit:'Stück',quantity:1,ownerName:'Alex'}]}]};
  const model = {dissolutionPreview:vi.fn().mockResolvedValue(preview),dissolveHousehold:vi.fn().mockResolvedValue(undefined)};
  const done = vi.fn();
  render(<HouseholdDissolution model={model} onDissolve={done} onSharedList={vi.fn()} />);
  fireEvent.click(button('Haushalt auflösen'));
  await screen.findByText('Einkauf von Lisa');
  expect(button('Auflösung bestätigen').disabled).toBe(true);
  fireEvent.click(button('Alles gekauft'));
  fireEvent.click(button('Abbrechen'));
  expect(model.dissolveHousehold).not.toHaveBeenCalled();
  fireEvent.click(button('Haushalt auflösen'));
  fireEvent.click(await screen.findByRole('button',{name:'Alle Haken freigeben'}));
  fireEvent.click(button('Auflösung bestätigen'));
  await vi.waitFor(() => expect(done).toHaveBeenCalledOnce());
  expect(model.dissolveHousehold).toHaveBeenCalledWith(preview,[{tripId:'trip',version:2,items:[{itemId:'glass',quantity:0}]}]);
});

test('F09 · Gekaufte Teilmenge eines ausgeschiedenen Mitglieds gezielt bestätigen', async () => {
  const trip={id:'trip',version:4,shopperName:'Lisa',items:[{itemId:'id',name:'Glas',ownerName:'Alex',quantity:2,unit:'Stück'}]};
  const model={getPurchaseReviews:vi.fn().mockResolvedValue([trip]),resolvePurchase:vi.fn().mockResolvedValue(undefined)};
  render(<HouseholdDissolution model={model} />);
  fireEvent.click(button('Einkäufe ausgeschiedener Mitglieder prüfen'));
  const input=await screen.findByLabelText(/Gekaufte Menge · Glas/);
  fireEvent.change(input,{target:{value:'3'}});
  expect(button('Einkauf bestätigen').disabled).toBe(true);
  fireEvent.change(input,{target:{value:'0,5'}});
  fireEvent.click(button('Einkauf bestätigen'));
  await screen.findByText('Einkauf geprüft.');
  expect(model.resolvePurchase).toHaveBeenCalledWith({tripId:'trip',version:4,items:[{itemId:'id',quantity:0.5}]});
});

test('#99 · dieselbe Karte übergibt den Fokus erneut, eine Eingabe behält ihn', async () => {
  const card = {name:'Glas',shares:items};
  const model = {getShoppingTrips:async () => [mine],setTripQuantity:vi.fn()};
  render(<ShoppingTrips model={model} householdId="home" items={items}>
    {(_,pick) => <input type="checkbox" aria-label="Glas" onChange={() => pick(card)} />}
  </ShoppingTrips>);
  const choice = await screen.findByRole('combobox',{name:'Artikel und Empfänger'});
  const trigger = screen.getByRole('checkbox',{name:'Glas'});
  for (let i=0;i<2;i++) {
    trigger.focus();
    fireEvent.click(trigger);
    expect(document.activeElement).toBe(button('Abbrechen'));
    expect(choice.value).toBe('');
    choice.focus();
    fireEvent.change(choice,{target:{value:'lisa-glass'}});
    expect(document.activeElement).toBe(choice);
  }
  expect(model.setTripQuantity).not.toHaveBeenCalled();
});
