import { expect, test } from 'vitest';
import { correctCard, shoppingCards, takeCard, type ShoppingPosition, type ShoppingTrip } from './index.js';

test('Ein Haken enthält nur die offenen Anteile, eine Rückgabe nur die eigenen Korbmengen', () => {
  const milk = { name:'Milch', unit:'l' };
  const position: ShoppingPosition = { ...milk, id:'position', quantity:4, shares:[
    { ...milk, id:'a', membershipId:'alex', ownerName:'Alex', recipient:'SELF', quantity:1 },
    { ...milk, id:'l', membershipId:'lisa', ownerName:'Lisa', recipient:'MEMBER', quantity:2 },
    { ...milk, id:'all', ownerName:null, recipient:'ALL', quantity:1 }
  ] };
  const trip: ShoppingTrip = { id:'trip', shopperName:'Alex', mine:true, status:'OPEN', version:1, items:[
    { ...milk, itemId:'a', ownerName:'Alex', quantity:1 },
    { ...milk, itemId:'l', ownerName:'Lisa', quantity:0.75 }
  ] };
  const { cards, baskets } = shoppingCards([position],[trip],'mil','lisa');
  expect(cards[0].open).toBe(2.25);
  expect(cards[0].checked).toBe(false);
  expect(takeCard(cards[0])).toEqual({ positionId:'position', expected:[
    { itemId:'l', quantity:1.25 }, { itemId:'all', quantity:1 }
  ] });
  expect(baskets[0].quantity).toBe(1.75);
  const expected = [{ itemId:'a', quantity:1 }, { itemId:'l', quantity:0.75 }];
  const corrected = [{ itemId:'a', quantity:0 }, { itemId:'l', quantity:0.5 }];
  expect(correctCard(baskets[0],corrected)).toEqual({ positionId:'position', tripId:'trip', expected, corrected });
  expect(correctCard(baskets[0])).toEqual({ positionId:'position', tripId:'trip', expected,
    corrected:[{ itemId:'a', quantity:0 }, { itemId:'l', quantity:0 }] });
});
