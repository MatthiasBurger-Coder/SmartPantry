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

test('Korrektur, Abbruch und Abschluss betreffen nur den eigenen Anteil', async () => {
  const model={applyShoppingCard:vi.fn(),completeTrip:vi.fn()};
  const state={membershipId:'m',positions:[{id:'p',name:'Glas',unit:'Stück',shares:items}],
    trips:[{...mine,items:[glass]},other]};
  render(<ShoppingTrips model={model} state={state} householdId="home" reload={vi.fn()} failed={vi.fn()}>{()=>null}</ShoppingTrips>);
  fireEvent.click(button('Menge korrigieren'));
  fireEvent.click(button('Abbrechen'));
  expect(model.applyShoppingCard).not.toHaveBeenCalled();
  fireEvent.click(button('Menge korrigieren'));
  fireEvent.change(screen.getByRole('spinbutton'),{target:{value:'0.5'}});
  fireEvent.click(button('Menge speichern'));
  await screen.findByText('Mengen im Korb gespeichert.');
  expect(model.applyShoppingCard).toHaveBeenCalledWith('home',expect.objectContaining({
    tripId:'a',corrected:[{itemId:'lisa-glass',quantity:0.5}]}));
  fireEvent.click(button('Einkauf abschließen'));
  fireEvent.click(button('Fertig'));
  expect(model.completeTrip).toHaveBeenCalledWith('home','a',1,[{itemId:'lisa-glass',quantity:1}]);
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
