// @vitest-environment jsdom
import React from 'react';
import {afterEach, expect, test, vi} from 'vitest';
import {act, cleanup, fireEvent, render, screen} from '@testing-library/react';
import {Notifications} from './Notifications';

afterEach(cleanup);
test('Entzogene Rechte entfernen das Ziel des Hinweises vor dem Öffnen', async () => {
  const model = { getNotifications:vi.fn().mockResolvedValue([{id:'notice',kind:'REVIEW_OPEN_QUANTITIES',
    householdId:'old',createdAt:'2026-01-01T10:00:00Z'}]),getHousehold:vi.fn().mockResolvedValue({id:'new',role:'ADMIN'}) };
  const open = vi.fn();
  render(<Notifications title={React.createRef()} model={model} onSharedList={open} />);
  fireEvent.click(await screen.findByRole('button',{name:'Gemeinschaftsliste ansehen'}));
  await screen.findByText('Das Ziel ist nicht mehr verfügbar.');
  expect(open).not.toHaveBeenCalled();
  expect(screen.queryByRole('button',{name:'Gemeinschaftsliste ansehen'})).toBeNull();
});

test('Eine verspätete Zielprüfung öffnet die Liste nach Verlassen der Hinweise nicht mehr', async () => {
  let release;
  const model = {getNotifications:async () => [{id:'n',householdId:'h',createdAt:'2026-01-01T10:00:00Z'}],
    getHousehold:() => new Promise(resolve => {release = resolve;})};
  const open = vi.fn();
  const view = render(<Notifications title={React.createRef()} model={model} onSharedList={open} />);
  fireEvent.click(await screen.findByRole('button',{name:'Gemeinschaftsliste ansehen'}));
  view.unmount();
  await act(async () => release({id:'h',role:'ADMIN'}));
  expect(open).not.toHaveBeenCalled();
});
