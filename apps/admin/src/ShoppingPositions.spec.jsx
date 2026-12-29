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
  expect(view.container.querySelector('details').open).toBe(true);
  expect(screen.queryByRole('button',{name:'Glas für Alex · offene Menge ändern · 1 Stück'})).toBeNull();
  expect(screen.queryByRole('button',{name:'Entfernen · Glas'})).toBeNull();
  fireEvent.click(button('Glas für alle · offene Menge ändern · 1 Stück'));
  fireEvent.change(screen.getByLabelText('Neue offene Menge'),{target:{value:'0'}});
  fireEvent.click(button('Änderung speichern'));
  await vi.waitFor(() => expect(model.setOwnOpenQuantity).toHaveBeenCalledWith('h','all',0,undefined));
  await vi.waitFor(() => expect(screen.queryByRole('button',{name:'Änderung speichern'})).toBeNull());
  view.rerender(panel(true));
  fireEvent.click(button('Glas für Alex · offene Menge ändern · 1 Stück'));
  fireEvent.click(button('Abbrechen'));
  fireEvent.click(button('Entfernen · Glas'));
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

test('#95 · Filtern weist nichts zu, der Haken übernimmt alle offenen Anteile', async () => {
  const olive = {name:'Marktoliven',unit:'Glas',quantity:1};
  const lisa = {...olive,id:'l',recipient:'MEMBER',membershipId:'li',ownerName:'Lisa'};
  const alex = {...olive,id:'a',recipient:'SELF',membershipId:'al',ownerName:'Alex'};
  const positions = [
    {...olive,id:'o',quantity:2,shares:[alex,lisa]},
    {name:'Brot',id:'b',quantity:1,unit:'Stück',shares:[{...alex,name:'Brot',id:'b1',unit:'Stück'}]},
    {name:'Milch',id:'m',quantity:1,unit:'Liter',shares:[{name:'Milch',id:'m1',quantity:1,unit:'Liter',recipient:'ALL',ownerName:null}]}
  ];
  const trip = {id:'t',mine:true,version:4,items:[]};

  const state={positions,trips:[],membershipId:'al',revision:0};
  const model = {getHousehold:async () => home, getShoppingSyncState:async()=>state,
    shoppingRevision:async()=>state,applyShoppingCard:vi.fn(async () => {
      state.trips=[{...trip,shopperName:'Alex',items:[{...alex,itemId:'a'},{...lisa,itemId:'l'}]}];
    })};
  render(<ShoppingLists initialShared model={model} items={[]} setItems={vi.fn()} />);
  const find = await screen.findByRole('searchbox');
  fireEvent.change(find,{target:{value:' OLIV '}});
  fireEvent.click(button('Für Lisa'));
  expect(screen.getAllByRole('article')).toHaveLength(1);
  expect(screen.getByText('2 Glas')).toBeTruthy();
  expect(screen.getByText(/Alex · Offene Menge/)).toBeTruthy();
  fireEvent.click(screen.getByRole('checkbox'));
  await screen.findByText('Im Korb von Alex');
  expect(model.applyShoppingCard).toHaveBeenCalledWith('h',expect.objectContaining({
    expected:[{itemId:'a',quantity:1},{itemId:'l',quantity:1}]
  }));
  expect(screen.queryByRole('checkbox')).toBeNull();
  expect(find.value).toBe(' OLIV ');
  fireEvent.click(button('Für alle'));
  expect(screen.getByText('Keine passenden Artikel.')).toBeTruthy();
  fireEvent.change(find,{target:{value:''}});
  expect(screen.getByRole('article',{name:'Milch'})).toBeTruthy();
  fireEvent.click(button('Persönlich'));
  fireEvent.click(button('Gemeinschaftsliste'));
  expect((await screen.findByRole('searchbox')).value).toBe('');
  expect(button('Alle (3)').getAttribute('aria-pressed')).toBe('true');
});

test('#95 · Plus trifft nur den persönlichen Anteil des gewählten Brots', async () => {
  const positions = ['eins','zwei'].map(id => ({
    id,name:'Brot',quantity:1,unit:'Stück',
    shares:[{id:id+'-ich',name:'Brot',recipient:'SELF',membershipId:'me',ownerName:'Alex',quantity:1,unit:'Stück'}]
  }));
  const model = {setOwnOpenQuantity:vi.fn()};
  const reload = vi.fn();
  render(<ShoppingPositions positions={positions} model={model} homeId="h" reload={reload} />);
  const cards = screen.getAllByRole('article',{name:'Brot'});
  fireEvent.click(within(cards[0]).getByRole('button',{name:'Brot für Alex erhöhen'}));
  await vi.waitFor(() => expect(reload).toHaveBeenCalledOnce());
  expect(model.setOwnOpenQuantity.mock.calls).toEqual([['h','eins-ich',2,undefined]]);
});

test('#95 · gemeinsamer Dialog trennt Auswahl und Anlage und öffnet nach Abbruch ohne Vorbelegung', async () => {
  const members = [{id:'m',displayName:'Alex'},{id:'l',displayName:'Lisa'}];
  const create = vi.fn(async () => ({}));
  const model = {getHousehold:async () => home, getShoppingSyncState:async()=>({positions:[],trips:[]}),
    getPrivateItems:async () => [], getHouseholdMembers:async () => ({...home,membershipId:'m',members}),
    sharedItemCreation:vi.fn(() => create)};
  render(<ShoppingLists initialShared model={model} items={[]} setItems={vi.fn()} />);
  const add = await screen.findByRole('button',{name:'Gemeinsamen Artikel hinzufügen'});
  const fill = (name,value) => fireEvent.change(screen.getByLabelText(name),{target:{value}});
  fireEvent.click(add);
  fill('Artikelname','Milch');
  fill('Einheit','Liter');
  fill('Bedarf','ALL');
  fireEvent.click(button('Abbrechen'));
  expect(model.sharedItemCreation).not.toHaveBeenCalled();
  fireEvent.click(add);
  expect(screen.getByLabelText('Artikelname').value).toBe('');
  expect(screen.getByLabelText('Bedarf').value).toBe('SELF');
  fill('Artikelname','  Marktoliven ');
  fill('Einheit','Glas');
  fill('Bedarf','MEMBER');
  await screen.findByRole('option',{name:'Lisa'});
  expect(screen.queryByRole('option',{name:'Alex'})).toBeNull();
  fill(/Für welches Mitglied/,'l');
  fireEvent.click(button('Hinzufügen'));
  await screen.findByText('Artikel in der Gemeinschaftsliste gespeichert.');
  expect(create).toHaveBeenCalledOnce();
  expect(model.sharedItemCreation).toHaveBeenCalledWith('h',{
    name:'Marktoliven',unit:'Glas',quantity:1,recipient:'MEMBER',membershipId:'l'
  });
});

test('#95 · reservierter Eigenanteil kann erst nach Freigabe zurück auf die private Liste', async () => {
  const own = {...existing.shares[0],id:'ich',recipient:'SELF',membershipId:'m'};
  const withdraw = vi.fn();
  const model = {renameShoppingPosition:vi.fn(),setOwnOpenQuantity:vi.fn().mockRejectedValue(new Error('Konflikt'))};
  const panel = trips => <ShoppingPositions model={model} positions={[{...existing,shares:[own]}]} trips={trips}
    onWithdraw={withdraw} homeId="h" reload={vi.fn()} />;
  const view = render(panel([{mine:false,items:[{itemId:'ich',quantity:1}]}]));
  expect(screen.queryByText('Auf private Liste')).toBeNull();
  expect(screen.queryByRole('checkbox')).toBeNull();
  view.rerender(panel([]));
  fireEvent.click(button('Glas für Alex verringern'));
  expect((await screen.findByRole('alert')).textContent).toBe('Konflikt');
  fireEvent.click(button('Auf private Liste · Glas für Alex'));
  expect(withdraw).toHaveBeenCalledWith(expect.objectContaining({id:'ich',quantity:1}));
  fireEvent.click(button('Bezeichnung ändern · Glas'));
  fireEvent.change(screen.getByLabelText('Gemeinsame Bezeichnung'),{target:{value:' Oliven '}});
  fireEvent.click(button('Änderung speichern'));
  await vi.waitFor(() => expect(model.renameShoppingPosition).toHaveBeenCalledWith('h','p','Oliven',undefined));
});

test('Persönliche Karten zeigen Menge, Notiz und getrennte Filter für private und geteilte Artikel', async () => {
  const shared = {id:'two',name:'Kaffee',unit:'kg',quantity:0.5,householdId:home.id,householdName:home.name};
  const model = {getHousehold:async () => home};
  render(<ShoppingLists model={model} items={[privateGlass,shared]} />);
  await screen.findByRole('button',{name:'Alle (2)'});
  expect(screen.getAllByRole('listitem')).toHaveLength(2);
  fireEvent.click(button('Geteilt'));
  expect(screen.getByRole('listitem').querySelector('summary').textContent).toContain('0,5 kg');
  expect(screen.getByText('Zuhause')).toBeTruthy();
  const search = screen.getByRole('searchbox',{name:'Artikel suchen'});
  fireEvent.change(search,{target:{value:' GLA '}});
  expect(screen.getByText('Keine passenden Artikel.')).toBeTruthy();
  fireEvent.click(button('Privat'));
  expect(screen.getByText('Private Notiz: Nur privat')).toBeTruthy();
  const card = screen.getByRole('listitem');
  fireEvent.click(card.querySelector('summary'));
  expect(card.querySelector('details').open).toBe(false);
  fireEvent.click(card.querySelector('summary'));
  expect(card.querySelector('details').open).toBe(true);
  fireEvent.click(button('Alle (2)'));
  expect(screen.getAllByRole('listitem')).toHaveLength(1);
});

test('#103 · Netzverlust sperrt Schreiben, Abgleich bewahrt den Entwurf und Entzug entfernt die Liste',async()=>{
  const state={positions:[existing],trips:[],membershipId:'me',revision:1,versions:{}};
  const next=Promise.withResolvers();
  const model={getHousehold:async()=>home,getShoppingSyncState:vi.fn().mockResolvedValueOnce(state)
    .mockReturnValueOnce(next.promise).mockRejectedValue({status:404}),
    shoppingRevision:async()=>({revision:1}),renameShoppingPosition:vi.fn()};
  render(<ShoppingLists initialShared model={model} items={[]} setItems={vi.fn()} />);
  fireEvent.click(await screen.findByRole('button',{name:'Bezeichnung ändern · Glas'}));
  const draft=screen.getByLabelText('Gemeinsame Bezeichnung');
  fireEvent.change(draft,{target:{value:'Flasche'}});
  fireEvent(window,new Event('offline'));
  expect(button('Änderung speichern').disabled).toBe(true);
  fireEvent(window,new Event('online'));
  expect(button('Änderung speichern').disabled).toBe(true);
  next.resolve({...state,revision:2,positions:[{...existing,name:'Dose'}]});
  await screen.findByRole('article',{name:'Dose'});
  expect(draft.value).toBe('Flasche');
  expect(button('Änderung speichern').disabled).toBe(false);
  expect(model.renameShoppingPosition).not.toHaveBeenCalled();
  fireEvent(window,new Event('online'));
  await screen.findByText('Die Gemeinschaftsliste ist nicht mehr verfügbar.');
  expect(screen.queryByRole('article')).toBeNull();
  expect(screen.queryByDisplayValue('Flasche')).toBeNull();
});
