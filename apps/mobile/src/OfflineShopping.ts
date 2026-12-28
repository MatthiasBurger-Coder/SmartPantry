import type { SharedItem, ShoppingTrip } from '@smartpantry/api';
import type { CommunityModel } from './CommunityScreen';

type Change = { itemId: string; quantity: number; version: number; conflict?: boolean };
type Group = { id: string; name: string; unit: string; shares: string[] };
export type SavedCart = {
  owner: string; home: string; name: string; membership: string;
  trip: ShoppingTrip; available: SharedItem[]; groups?: Group[]; changes: Change[]; syncConfirmed?: boolean;
};
export type CartStorage = {
  read(): Promise<SavedCart | null>; write(cart: SavedCart | null): Promise<void>; hasPending(owner: string): Promise<boolean>
};
type View = {
  home: string; name: string; trips: ShoppingTrip[]; items: SharedItem[];
  groups: Group[]; offline: boolean; changes: Change[]; notice: string; revoked: boolean;
};
const empty: View = { home: '', name: '', trips: [], items: [], groups: [], offline: false, changes: [], notice: '', revoked: false };
const revoked = 'Deine frühere Mitgliedschaft ist beendet. Der lokale Einkaufsstand wurde entfernt.';
const unavailable = 'Der Einkauf ist beendet. Offene Änderungen konnten nicht übernommen werden.';
const connection = (err: unknown) => (err as { code?: string })?.code === 'CONNECTION_UNCONFIRMED';
export const isConnectionUnconfirmed = connection;

function availableRows(items: SharedItem[], trips: ShoppingTrip[]) {
  const taken = new Map<string, number>();
  for (const trip of trips.filter(t => !t.mine)) for (const line of trip.items)
    taken.set(line.itemId, (taken.get(line.itemId) ?? 0) + Math.round(1000 * line.quantity));
  return items.map(row => ({ ...row, quantity: Math.max(0, Math.round(1000 * row.quantity) - (taken.get(row.id) ?? 0)) / 1000 }));
}
function preview(cart: SavedCart) {
  const items = [...cart.trip.items];
  for (const change of cart.changes) {
    if (change.conflict) continue;
    const row = cart.available.find(row => row.id === change.itemId);
    const index = items.findIndex(line => line.itemId === change.itemId);
    if (index >= 0) items.splice(index, 1);
    if (row && change.quantity > 0) items.push({ itemId: row.id, name: row.name, unit: row.unit,
      ownerName: row.ownerName, quantity: change.quantity });
  }
  return { ...cart.trip, items };
}

// Ein aktiver Einkauf pro Konto. Alle Geräteänderungen einschließlich Wiederholungen durchlaufen dieselbe Warteschlange.
export class OfflineShopping {
  private queue = Promise.resolve();
  private generation = 0;
  private trusted = '';
  private connected = true;
  private retry = false;
  private view = empty;
  private listeners = new Set<() => void>();
  constructor(private model: CommunityModel, private storage: CartStorage) {}
  snapshot = () => this.view;
  subscribe = (listener: () => void) => { this.listeners.add(listener); return () => { this.listeners.delete(listener); }; };
  private show(view: View) { this.view = view; this.listeners.forEach(listener => listener()); }
  private serial<T>(work: () => Promise<T>) {
    const operation = this.queue.then(work);
    this.queue = operation.then(() => {}, () => {});
    return operation;
  }
  suspend() { this.generation++; this.trusted = ''; this.show(empty); }
  async pendingWithoutSession() {
    const owner = await this.model.unverifiedCartOwner();
    return !!owner && await this.storage.hasPending(owner) && await this.model.unverifiedCartOwner() === owner;
  }
  retryIfNeeded() {
    if (!this.retry || !this.connected || this.model.snapshot().screen !== 'account') return Promise.resolve();
    this.retry = false;
    return this.open();
  }
  connectivity(connected: boolean) {
    this.connected = connected;
    if (this.model.snapshot().screen === 'account') return this.open();
    return Promise.resolve();
  }
  clear(report = false) {
    const hadCart = !!this.trusted || this.view.revoked;
    this.suspend();
    const generation = this.generation;
    this.retry = false;
    if (report && hadCart) this.show({ ...empty, notice: revoked, revoked: true });
    return this.serial(async () => {
      if (report && !hadCart && await this.storage.read() && generation === this.generation)
        this.show({ ...empty, notice: revoked, revoked: true });
      await this.storage.write(null);
    });
  }
  private session() {
    const owner = this.model.activeAccountId();
    const generation = this.generation;
    return { owner, check: () => {
      if (this.model.activeAccountId() !== owner || generation !== this.generation)
        throw new Error('Bitte die aktuelle Sitzung prüfen.');
    } };
  }
  async open(home?: string) {
    const session = this.session();
    return this.serial(async () => {
      session.check();
      let saved = await this.storage.read();
      session.check();
      if (saved && saved.owner !== session.owner) {
        await this.storage.write(null);
        saved = null;
        this.trusted = '';
        this.show(empty);
      }
      if (home || saved) await this.refresh(session, home ?? saved!.home, saved);
    });
  }
  async change(home: string, trip: ShoppingTrip, item: string, quantity: number) {
    const session = this.session();
    return this.serial(async () => {
      const saved = await this.storage.read();
      session.check();
      if (!saved || saved.owner !== session.owner || saved.home !== home || saved.trip.id !== trip.id ||
          saved.membership !== this.trusted || saved.trip.version !== trip.version)
        throw new Error('Der Einkauf wurde inzwischen geändert. Bitte öffne ihn erneut.');
      const old = saved.changes.find(change => change.itemId === item);
      if (old?.conflict) throw new Error('Prüfe zuerst die zwischenzeitliche Änderung.');
      saved.syncConfirmed = false;
      if (old) old.quantity = quantity;
      else saved.changes.push({ itemId: item, quantity, version: trip.version });
      await this.storage.write(saved);
      session.check();
      await this.refresh(session, home, saved);
    });
  }
  discardConflict(item: string) {
    const session = this.session();
    return this.serial(async () => {
      const saved = await this.storage.read();
      session.check();
      if (!saved || saved.owner !== session.owner || saved.membership !== this.trusted) return;
      saved.changes = saved.changes.filter(change => change.itemId !== item || !change.conflict);
      await this.storage.write(saved);
      session.check();
      this.show({ ...this.view, changes: saved.changes });
    });
  }
  private async refresh(session: ReturnType<OfflineShopping['session']>, home: string, saved: SavedCart | null) {
    let notice = '';
    const recovering = !!saved?.changes.length && (this.view.offline || !this.trusted || this.retry);
    const forget = async () => {
      session.check();
      this.trusted = '';
      this.show({ ...empty, notice: revoked, revoked: true });
      await this.storage.write(null);
    };
    try {
      if (!this.connected) throw Object.assign(new Error('Keine Verbindung.'), { code: 'CONNECTION_UNCONFIRMED' });
      const details = await this.model.getHouseholdMembers();
      session.check();
      if (details.id !== home || (saved && (saved.membership !== details.membershipId || saved.home !== home))) {
        await forget();
        return;
      }
      const [remoteTrips, positions] = await Promise.all([this.model.getShoppingTrips(home), this.model.getShoppingPositions(home)]);
      const remoteItems = positions.flatMap(position => position.shares);
      const groups = positions.filter(position => position.shares.length > 1).map(position => ({
        id: position.id, name: position.name, unit: position.unit, shares: position.shares.map(row => row.id)
      }));
      session.check();
      this.retry = false;
      const mine = remoteTrips.find(trip => trip.mine && trip.status === 'OPEN');
      if (saved && saved.trip.id !== mine?.id && saved.changes.length) notice = unavailable;
      if (!mine) {
        await this.storage.write(null);
        session.check();
        this.trusted = '';
        this.show({ ...empty, home, name: details.name, trips: remoteTrips, items: remoteItems, groups, notice });
        return;
      }
      saved = { owner: session.owner, home, name: details.name, membership: details.membershipId, trip: mine,
        available: availableRows(remoteItems, remoteTrips), groups, changes: saved?.trip.id === mine.id ? saved.changes : [],
        syncConfirmed: saved?.trip.id === mine.id && saved.syncConfirmed };
      this.trusted = saved.membership;
      await this.storage.write(saved);
      for (const change of [...saved.changes]) {
        session.check();
        const quantity = saved.trip.items.find(line => line.itemId === change.itemId)?.quantity ?? 0;
        if (quantity === change.quantity) {
          notice = change.quantity ? 'Diese Menge ist bereits in deinem Korb.' : 'Haken zurückgenommen.';
        } else {
          if (change.conflict || saved.trip.version !== change.version ||
              !saved.available.some(row => row.id === change.itemId && row.quantity >= change.quantity)) {
            change.conflict = true;
            await this.storage.write(saved);
            continue;
          }
          try {
            const result = await this.model.setTripQuantity(home, mine.id, change.itemId, change.quantity, change.version);
            session.check();
            const previousVersion = change.version;
            for (const next of saved.changes) if (next.version === previousVersion) next.version = result.version;
            saved.trip = result;
            notice = result.notice === 'ALREADY_MARKED' ? 'Diese Menge ist bereits in deinem Korb.' :
              change.quantity ? 'Menge im eigenen Korb gespeichert.' : 'Haken zurückgenommen.';
          } catch (error) {
            if (![404, 409].includes((error as {status?: number})?.status ?? 0)) throw error;
            const access = await this.model.getHouseholdMembers();
            session.check();
            if (access.id !== home || access.membershipId !== saved.membership) { await forget(); return; }
            change.conflict = true;
            await this.storage.write(saved);
            continue;
          }
        }
        saved.changes = saved.changes.filter(row => row !== change);
        await this.storage.write(saved);
      }
      if (recovering && !saved.changes.length) saved.syncConfirmed = true;
      if (saved.syncConfirmed) notice = ('Abgleich abgeschlossen. ' + notice).trimEnd();
      await this.storage.write(saved);
      session.check();
      this.show({ ...empty, home, name: saved.name, trips: remoteTrips.map(t => t.id === mine.id ? saved!.trip : t),
        items: remoteItems, groups, changes: saved.changes, notice });
    } catch (error) {
      session.check();
      if ([403, 404].includes((error as {status?: number})?.status ?? 0)) { await forget(); return; }
      this.retry = !!saved?.changes.some(change => !change.conflict);
      if (!connection(error) || !saved || this.trusted !== saved.membership || saved.home !== home) throw error;
      this.show({ ...empty, home, name: saved.name, trips: [preview(saved)], items: saved.available,
        offline: true, groups: saved.groups ?? [], changes: saved.changes, notice: 'Letzter geladener Einkaufsstand.' });
    }
  }
}
