import { createContext, useContext, useSyncExternalStore } from 'react';
import { OfflineShopping, type CartStorage, type SavedCart } from './OfflineShopping';
import type { SQLiteDatabase } from 'expo-sqlite';

export const ShoppingCache = createContext<OfflineShopping | null>(null);
const noSubscription = () => () => {};
const noSnapshot = () => null;
export function useShoppingCache() {
  const cache = useContext(ShoppingCache);
  const view = useSyncExternalStore(cache?.subscribe ?? noSubscription, cache?.snapshot ?? noSnapshot);
  return { cache, view };
}
export function cartStorage(): CartStorage {
  let connection: Promise<SQLiteDatabase> | undefined;
  async function connect() {
    const { defaultDatabaseDirectory, openDatabaseAsync } = await import('expo-sqlite');
    const db = await openDatabaseAsync('cart.db', {}, defaultDatabaseDirectory + '/shopping');
    await db.execAsync('PRAGMA secure_delete=ON; CREATE TABLE IF NOT EXISTS cart (id INTEGER PRIMARY KEY CHECK(id=1), owner TEXT NOT NULL, waiting INTEGER NOT NULL, body TEXT NOT NULL)');
    return db;
  }
  function database() {
    connection ??= connect().catch(error => { connection = undefined; throw error; });
    return connection;
  }
  return {
    async hasPending(owner) {
      return !!await (await database()).getFirstAsync('SELECT 1 FROM cart WHERE owner=? AND waiting>0', owner);
    },
    async read() {
      const row = await (await database()).getFirstAsync<{body: string}>('SELECT body FROM cart WHERE id=1');
      return row ? JSON.parse(row.body) as SavedCart : null;
    },
    async write(cart) {
      const db = await database();
      if (!cart) await db.runAsync('DELETE FROM cart');
      else await db.runAsync('INSERT OR REPLACE INTO cart(id,owner,waiting,body) VALUES(1,?,?,?)',
        cart.owner, cart.changes.length + (cart.cards?.length ?? 0) + (cart.fields?.length ?? 0), JSON.stringify(cart));
    }
  };
}
