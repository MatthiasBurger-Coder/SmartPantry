// @vitest-environment jsdom
import React from 'react';
import { afterEach, expect, test, vi } from 'vitest';
import { cleanup, fireEvent, render, screen, within } from '@testing-library/react';
import { DashboardDemo, DemoNavigation, DemoSettings, DemoTools, DemoContent } from './DashboardDemo';

afterEach(() => {
  cleanup();
  vi.restoreAllMocks();
  vi.unstubAllGlobals();
});

function dashboard(session) {
  return <DashboardDemo key={session}>
    <DemoNavigation /><DemoSettings /><DemoTools /><DemoContent />
  </DashboardDemo>;
}

test('HOME-02 · alle festen Angaben aus #67 bleiben unabhängig vom Konto', () => {
  render(dashboard('Sam'));
  const tiles = document.querySelectorAll('.demo-cards button');
  expect(Array.from(tiles, tile => Array.from(tile.children, node => node.textContent))).toEqual([
    ['Einkaufsliste', '14 Produkte', '+3 neu heute', '7 erledigt · 14 offen'],
    ['Kassenbons', '12 Belege', 'Zuletzt gestern hochgeladen', '142,30 € diesen Monat'],
    ['Gemeinschaften', '1 Aktiv', 'Familie Alex (3 Mitglieder)', 'Zuletzt aktiv vor 2 Std.'],
    ['Einstellungen (Config)', 'System bereit', 'Benachrichtigungen aktiv', 'Profil & App konfiguriert']
  ]);
  for (const tile of tiles) expect(tile.querySelector('svg')).toBeTruthy();
  expect(screen.getAllByRole('heading').map(node => node.textContent)).toEqual([
    'Einkaufsliste (Vorschau)', 'Kassenbons (Letzte Belege)'
  ]);
  expect(screen.getAllByRole('checkbox').map(box => box.labels[0].textContent)).toEqual([
    'Milch (1 Liter) - Hinzugefügt heute', 'Brot (500 g) - Hinzugefügt heute', 'Äpfel (1 kg)', 'Eier (10er Pack)'
  ]);
  expect(Array.from(document.querySelectorAll('.demo-receipt'), row =>
    Array.from(row.children).flatMap(column => [column.firstChild.textContent, column.querySelector('small').textContent]))).toEqual([
    ['REWE', 'Gestern, 17:24 Uhr', '24,15 €', '(12 Artikel)'],
    ['ALDI Süd', '21. Okt, 11:15 Uhr', '18,30 €', '(7 Artikel)'],
    ['EDEKA', '18. Okt, 14:02 Uhr', '32,85 €', '(15 Artikel)'],
    ['Lidl', '14. Okt, 09:40 Uhr', '12,10 €', '(4 Artikel)']
  ]);
});

test('HOME-04 · nur die gewählte Checkbox ändert sich, Sitzungswechsel und Abmeldung verwerfen die Auswahl', () => {
  const request = vi.fn();
  vi.stubGlobal('fetch', request);
  const write = vi.spyOn(Storage.prototype, 'setItem');
  const { rerender, container } = render(dashboard('Alex'));
  const boxes = screen.getAllByRole('checkbox');
  const content = container.textContent;
  for (const box of boxes) {
    fireEvent.click(box);
    expect(boxes.filter(item => item.checked)).toEqual([box]);
    expect(container.textContent).toBe(content);
    fireEvent.click(box);
    expect(box.checked).toBe(false);
  }
  fireEvent.click(boxes[3]);
  fireEvent.click(screen.getByText('Bon hochladen'));
  expect(boxes[3].checked).toBe(true);
  fireEvent.click(within(screen.getByRole('dialog')).getByText('Schließen'));
  rerender(dashboard('Sam'));
  expect(screen.getAllByRole('checkbox').every(box => !box.checked)).toBe(true);
  fireEvent.click(screen.getAllByRole('checkbox')[0]);
  rerender(null);
  rerender(dashboard('Sam'));
  expect(screen.getAllByRole('checkbox').every(box => !box.checked)).toBe(true);
  expect(container.textContent).toBe(content);
  expect(request).not.toHaveBeenCalled();
  expect(write).not.toHaveBeenCalled();
});
