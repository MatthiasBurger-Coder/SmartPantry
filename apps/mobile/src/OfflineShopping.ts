import type { ShoppingSyncState, CardInput, ShoppingCardAction, TripQuantity, SharedItem, ShoppingFieldChange, ShoppingPosition, ShoppingTrip } from '@smartpantry/api';
import type { CommunityModel } from './CommunityScreen';

type LocalOrder = {order?: number; attempted?: boolean};
type Change = LocalOrder & { itemId: string; quantity: number; version: number; eventId?: string; conflict?: boolean };
type PendingCard = LocalOrder & { action: ShoppingCardAction; targets: TripQuantity[]; name:string };
type Group = { id: string; name: string; unit: string; shares: string[] };
type Field = 'NAME' | 'OPEN_QUANTITY';
export type ListChange = ShoppingFieldChange & LocalOrder;
export type SavedCart = {
  owner: string; home: string; name: string; membership: string;
  trip: ShoppingTrip; available: SharedItem[]; groups?: Group[]; changes: Change[]; syncConfirmed?: boolean;
  positions?: ShoppingPosition[]; others?: ShoppingTrip[]; startKey?: string; admin?: boolean;
  fields?: ListChange[]; rejected?: ListChange[]; versions?: Record<string, number>;
  cards?: PendingCard[]; conflicts?: string[]; revision?: number;
  serverTime?: string; offset?: number;
};
export type CartStorage = {
  read(): Promise<SavedCart | null>; write(cart: SavedCart | null): Promise<void>; hasPending(owner: string): Promise<boolean>
};
type View = {
  home: string; name: string; trips: ShoppingTrip[]; items: SharedItem[];
  pendingCards:number; conflicts:string[]; groups: Group[]; offline: boolean; changes: Change[]; notice: string; revoked: boolean;
  positions: ShoppingPosition[]; fields: ListChange[]; rejected: ListChange[]; admin: boolean;
};
const empty: View = { pendingCards:0, conflicts:[],  home: '', name: '', trips: [], items: [], groups: [], positions: [], fields: [], rejected: [], admin: false,
  offline: false, changes: [], notice: '', revoked: false };
const revoked = 'Deine frühere Mitgliedschaft ist beendet. Der lokale Einkaufsstand wurde entfernt.';
const unavailable = 'Der Einkauf ist beendet. Offene Änderungen konnten nicht übernommen werden.';
const validQuantity = (value: number) => Number.isFinite(value) && value >= 0 && value <= 999999999.999 &&
  Math.round(value * 1000) / 1000 === value;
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
  for (const change of reservations(cart)) {
    if (change.conflict) continue;
    const row = cart.available.find(row => row.id === change.itemId);
    const index = items.findIndex(line => line.itemId === change.itemId);
    if (index >= 0) items.splice(index, 1);
    if (row && change.quantity > 0) items.push({ itemId: row.id, name: row.name, unit: row.unit,
      ownerName: row.ownerName, quantity: change.quantity });
  }
  return { ...cart.trip, items };
}
function reservations(cart: SavedCart): Change[] {
  return operations(cart).flatMap(op => 'field' in op ? [] : 'action' in op
    ? op.targets.map(line => ({...line,version:0})) : [op]);
}
function operations(saved: SavedCart) {
  return [...saved.changes,...(saved.cards ?? []),...(saved.fields ?? [])].sort((a,b)=>(a.order ?? 0)-(b.order ?? 0));
}
function nextOrder(saved: SavedCart) {
  return (operations(saved).at(-1)?.order ?? 0)+1;
}
function offlinePositions(saved: SavedCart) {
  const positions=(saved.positions ?? []).map(p=>({...p,shares:p.shares.map(r=>({...r}))}));
  const held=new Map<string,number>(), mine=new Map<string,number>();
  for (const trip of [saved.trip,...(saved.others ?? [])]) for (const row of trip.items) {
    const n=Math.round(1000*row.quantity);
    held.set(row.itemId,(held.get(row.itemId) ?? 0)+n);
    if (trip.mine) mine.set(row.itemId,n);
  }
  for (const op of operations(saved)) {
    if ('action' in op) {
      for (const line of op.targets) {
        const n=Math.round(1000*line.quantity);
        held.set(line.itemId,(held.get(line.itemId) ?? 0)-(mine.get(line.itemId) ?? 0)+n);
        mine.set(line.itemId,n);
      }
    } else if ('itemId' in op) {
      if (op.conflict) continue;
      const n=Math.round(1000*op.quantity);
      held.set(op.itemId,(held.get(op.itemId) ?? 0) - (mine.get(op.itemId) ?? 0) + n);
      mine.set(op.itemId,n);
    } else if (op.field==='NAME') {
      const p=positions.find(p=>p.id===op.targetId);
      if (p) { p.name=op.value; p.shares.forEach(r=>{r.name=op.value;}); }
    } else {
      const row=positions.flatMap(p=>p.shares).find(r=>r.id===op.targetId);
      if (row) row.quantity=(Math.round(1000*op.value)+(held.get(row.id) ?? 0))/1000;
    }
  }
  for (const p of positions) p.quantity=p.shares.reduce((n,r)=>n+Math.round(1000*r.quantity),0)/1000;
  return positions;
}

// Ein aktiver Einkauf pro Konto. Alle Geräteänderungen einschließlich Wiederholungen durchlaufen dieselbe Warteschlange.
export class OfflineShopping {
  private queue = Promise.resolve();
  private generation = 0;
  private trusted = '';
  private revision?: number;
  async checkRevision(home:string) {
    if (!this.connected || !this.trusted || home !== this.view.home || this.model.snapshot().screen !== 'account') return;
    const session = this.session();
    try {
      const hint = await this.model.shoppingRevision(home,this.trusted);
      session.check();
      if (this.view.offline || hint.revision !== this.revision) await this.open(home);
    } catch (error) {
      session.check();
      if ([403,404].includes((error as {status:number}).status)) return this.clear(true);
      this.show({...this.view,offline:true});
    }
  }
  private connected = true;
  private retry = false;
  private view = empty;
  private listeners = new Set<() => void>();
  constructor(readonly model: CommunityModel, private storage: CartStorage, private uuid = () => globalThis.crypto.randomUUID() as string) {}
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
  async restoreLocal() {
    const scope = await this.model.localShoppingScope();
    if (!scope) return false;
    return this.serial(async () => {
      const saved = await this.storage.read();
      if (!saved?.positions || saved.owner !== scope.owner || saved.home !== scope.home || saved.membership !== scope.membership ||
          !await this.model.restoreShoppingSession(scope)) return false;
      this.trusted = saved.membership;
      this.offline(saved);
      return true;
    });
  }
  private offline(saved: SavedCart) {
    const positions = offlinePositions(saved);
    const rows = saved.positions ? positions.flatMap(p => p.shares) : saved.available;
    this.show({ ...empty, home: saved.home, name: saved.name, trips: [preview({...saved, available: rows}), ...(saved.others ?? [])],
      items: rows, positions, offline: true, groups: saved.groups ?? [], fields: saved.fields ?? [], rejected: saved.rejected ?? [],
      pendingCards:saved.cards?.length ?? 0, conflicts:saved.conflicts ?? [], changes: saved.changes, admin: !!saved.admin, notice: 'Offline · Letzter geladener Einkaufsstand.' });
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
    const owner = this.model.activeShoppingAccountId();
    const generation = this.generation;
    return { owner, check: () => {
      if (this.model.activeShoppingAccountId() !== owner || generation !== this.generation)
        throw new Error('Bitte die aktuelle Sitzung prüfen.');
    } };
  }
  async field(field: Field, targetId: string, value: string | number) {
    const session = this.session();
    return this.serial(async () => {
      const saved = await this.storage.read();
      session.check();
      if (!saved || saved.owner !== session.owner || saved.membership !== this.trusted || !saved.serverTime)
        throw new Error('Die Zugehörigkeit zu dieser Liste ist nicht bestätigt.');
      const position = saved.positions?.find(p => field === 'NAME' ? p.id === targetId : p.shares.some(r => r.id === targetId));
      const share = position?.shares.find(r => r.id === targetId);
      if (field === 'OPEN_QUANTITY' && (!share || (share.recipient === 'MEMBER' && !saved.admin)))
        throw new Error('Diesen Anteil darf dein Konto nicht ändern.');
      if (!position || (field === 'NAME' ? typeof value !== 'string' || !value.trim() || [...value].length > 120 :
          typeof value !== 'number' || !validQuantity(value)))
        throw new Error('Bitte prüfe Bezeichnung und Menge.');
      const order=nextOrder(saved);
      const lastMark=saved.changes.filter(c=>c.itemId===targetId).at(-1)?.order ?? -1;
      saved.fields = (saved.fields ?? []).filter(f => f.attempted || f.field !== field || f.targetId !== targetId ||
        (field==='OPEN_QUANTITY' && (f.order ?? 0)<lastMark));
      const payload = field === 'NAME' ? {field, value: String(value).trim()} : {field, value: Number(value)};
      saved.fields.push({ ...payload, eventId: this.uuid(), membershipId: saved.membership, targetId, order,
        baseVersion: saved.versions?.[field + ':' + targetId] ?? 0, anchorTime: saved.serverTime,
        changedAt: Number.isFinite(saved.offset) ? new Date(Date.now() + saved.offset!).toISOString() : null });
      saved.rejected = saved.rejected?.filter(f => f.field !== field || f.targetId !== targetId);
      saved.syncConfirmed = false;
      await this.storage.write(saved);
      session.check();
      await this.refresh(session, saved.home, saved);
    });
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
  async card(input:CardInput) {
    const session=this.session();
    return this.serial(async () => {
      const saved=await this.storage.read();
      session.check();
      if (!saved || saved.owner!==session.owner || saved.membership!==this.trusted || !this.trusted)
        throw new Error('Zugehörigkeit nicht bestätigt.');
      const name=this.view.positions.find(row=>row.id===input.positionId)?.name ?? 'Artikel';
      const cards=saved.cards ??= [];
      const own=preview(saved).items;
      const targets=input.corrected ?? input.expected.map(row=>({
        itemId:row.itemId, quantity:(Math.round(1000*row.quantity)+
          Math.round(1000*(own.find(line=>line.itemId===row.itemId)?.quantity ?? 0)))/1000
      }));
      const same=cards.filter(row=>row.action.positionId===input.positionId);
      const unsent=same.length && same.every(row=>!row.attempted) &&
        !saved.trip.items.some(line=>targets.some(row=>row.itemId===line.itemId));
      if (unsent && input.corrected && targets.every(row=>!row.quantity)) {
        saved.cards=cards.filter(row=>!same.includes(row));
      } else {
        const action={...input,eventId:this.uuid(),membershipId:saved.membership};
        cards.push({action,targets,name,order:nextOrder(saved)});
      }
      saved.syncConfirmed=false;
      saved.conflicts=saved.conflicts?.filter(row=>row!==name);
      await this.storage.write(saved);
      session.check();
      await this.refresh(session,saved.home,saved);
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
      const old = saved.changes.filter(change => change.itemId === item).at(-1);
      if (old?.conflict) throw new Error('Prüfe zuerst die zwischenzeitliche Änderung.');
      const row = this.view.items.find(r => r.id === item);
      const available = row && availableRows([row], this.view.trips)[0].quantity;
      if (!validQuantity(quantity) || available === undefined || quantity > available)
        throw new Error('Bitte gib eine verfügbare Menge mit höchstens drei Nachkommastellen ein.');
      saved.syncConfirmed = false;
      const fieldOrder=saved.fields?.filter(f=>f.field==='OPEN_QUANTITY' && f.targetId===item).at(-1)?.order ?? -1;
      if (old && !old.attempted && (old.order ?? 0)>fieldOrder) old.quantity = quantity;
      else saved.changes.push({ itemId: item, quantity, version: trip.version, order:nextOrder(saved), eventId:this.uuid() });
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
  private async loadState(home: string, membership: string, session: ReturnType<OfflineShopping['session']>) {
    const sent=Date.now();
    const state=await this.model.getShoppingSyncState(home);
    session.check();
    return this.stateData(state,membership,sent);
  }
  private stateData(state: ShoppingSyncState, membership:string, sent:number) {
    const received=Date.now();
    if (state.membershipId!==membership) throw Object.assign(new Error(revoked),{status:403});
    const groups=state.positions.filter(p=>p.shares.length>1).map(p=>({
      id:p.id,name:p.name,unit:p.unit,shares:p.shares.map(r=>r.id)
    }));
    const positions=state.positions.map(position=>{
      const versions:Record<string,number>={};
      const keys=['NAME:'+position.id,...position.shares.map(row=>'OPEN_QUANTITY:'+row.id)];
      for (const key of keys) versions[key]=state.versions[key] ?? 0;
      return {...position,editContext:{membershipId:membership,serverTime:state.serverTime,receivedAt:received,versions}};
    });
    return {remote:state.trips,revision:state.revision,positions,groups,versions:state.versions,serverTime:state.serverTime,
      offset:Date.parse(state.serverTime)-(sent+received)/2};
  }
  private async sendField(saved: SavedCart, change: ListChange, session: ReturnType<OfflineShopping['session']>) {
    change.attempted=true;
    await this.storage.write(saved);
    const {attempted,order,...event}=change;
    let result;
    try { result=await this.model.syncShoppingField(saved.home,event); }
    catch (error) {
      if (![400,403,404,409].includes((error as {status?:number})?.status ?? 0)) throw error;
      const access=await this.model.getHouseholdMembers();
      session.check();
      if (access.id!==saved.home || access.membershipId!==saved.membership)
        throw Object.assign(new Error(revoked),{status:403});
      result={status:'CONFLICT',version:change.baseVersion};
    }
    // Stammdaten vor dem Quittieren aktualisieren. Geht die Antwort verloren, wird dieselbe ID wiederholt.
    const {remote,...state}=await this.loadState(saved.home,saved.membership,session);
    Object.assign(saved,state);
    if (result.status==='CONFLICT') (saved.rejected ??= []).push(change);
    else this.advanceFields(saved,change.field,change.targetId,change.baseVersion,result.version,order ?? 0);
    saved.fields=saved.fields?.filter(f=>f.eventId!==change.eventId);
    return remote;
  }
  private updateTrips(saved:SavedCart,remote:ShoppingTrip[]) {
    const current=remote.find(t=>t.mine);
    saved.startKey=current ? undefined : saved.startKey ?? this.uuid();
    saved.trip=current ?? {...saved.trip,id:'local-'+saved.startKey,version:0,items:[]};
    saved.others=remote.filter(t=>!t.mine);
    saved.available=availableRows(saved.positions!.flatMap(p=>p.shares),remote);
  }
  private advanceFields(saved: SavedCart, field: Field, target: string, before: number, after: number, order: number) {
    for (const next of saved.fields ?? []) if ((next.order ?? 0)>order && !next.attempted &&
        next.field===field && next.targetId===target && next.baseVersion===before) next.baseVersion=after;
  }
  private async refresh(session: ReturnType<OfflineShopping['session']>, home: string, saved: SavedCart | null) {
    let notice = '';
    const recovering = (!!saved?.changes.length || !!saved?.fields?.length || !!saved?.cards?.length) && (this.view.offline || !this.trusted || this.retry);
    const forget = async () => {
      session.check();
      this.trusted = '';
      this.show({ ...empty, notice: revoked, revoked: true });
      await this.storage.write(null);
    };
    try {
      if (!this.connected || this.model.snapshot().screen === 'offlineShopping')
        throw Object.assign(new Error('Keine Verbindung.'), { code: 'CONNECTION_UNCONFIRMED' });
      const details = await this.model.getHouseholdMembers();
      session.check();
      if (details.id !== home || (saved && (saved.membership !== details.membershipId || saved.home !== home))) {
        await forget();
        return;
      }
      const {remote,...state}=await this.loadState(home,details.membershipId,session);
      let remoteTrips=remote ?? await this.model.getShoppingTrips(home);
      const remoteItems = state.positions.flatMap(position => position.shares);
      session.check();
      this.retry = false;
      let mine = remoteTrips.find(trip => trip.mine && trip.status === 'OPEN');
      if (saved?.startKey && saved.changes.some(c => c.quantity > 0)) {
        let started;
        try {
          started = await this.model.shoppingTripCreation(home, saved.startKey)();
        } catch (error) {
          if ((error as {code?: string})?.code !== 'ACTIVE_TRIP') throw error;
          saved.changes.forEach(change => { change.conflict = true; });
        }
        session.check();
        if (started?.status === 'OPEN') {
          mine = started;
          if (!remoteTrips.some(t => t.id === started.id)) remoteTrips.push(started);
        } else if (started) { saved.changes = []; saved.startKey = undefined; notice = unavailable; }
      }
      if (saved && !saved.startKey && saved.trip.id !== mine?.id && saved.changes.length) notice = unavailable;
      const key = mine ? undefined : saved?.startKey ?? this.uuid();
      const trip = mine ?? { id: 'local-' + key, version: 0, shopperName: 'Ich', mine: true, status: 'OPEN', items: [] };
      let changes = (saved?.startKey || saved?.trip.id === trip.id) ? saved!.changes : [];
      if (saved?.startKey && mine) changes = changes.map(change => ({...change, version: mine!.version}));
      if (!mine) changes = changes.filter(change => change.quantity !== 0);
      saved = { owner: session.owner, home, name: details.name, membership: details.membershipId, trip, startKey: key,
        ...state, available: availableRows(remoteItems, remoteTrips), admin: details.role === 'ADMIN',
        others: remoteTrips.filter(t => !t.mine), changes, fields:saved?.fields, rejected: saved?.rejected,
        cards:saved?.cards,conflicts:saved?.conflicts,syncConfirmed: saved?.syncConfirmed };
      this.trusted = saved.membership;
      await this.storage.write(saved);
      await this.model.bindShoppingScope(home, saved.membership);
      for (const change of operations(saved)) {
        session.check();
        if ('action' in change) {
          if (!saved.cards?.includes(change)) continue;
          const {action}=change;
          if (!change.attempted && action.tripId?.startsWith('local-') && !saved.startKey)
            action.tripId=saved.trip.id;
          let conflict=!!action.tripId?.startsWith('local-');
          let confirmed:ShoppingSyncState | undefined;
          let applied=false;
          const sent=Date.now();
          if (!conflict) {
            change.attempted=true;
            await this.storage.write(saved);
            session.check();
            try {
              const response=await this.model.applyShoppingCard(home,action);
              confirmed=response?.state;
              applied=response?.code==='APPLIED';
            } catch (error) {
              if ((error as {status:number}).status!==409) throw error;
              confirmed=(error as {state?:ShoppingSyncState}).state;
              conflict=true;
            }
          }
          session.check();
          const {remote,...fresh}=confirmed ? this.stateData(confirmed,saved.membership,sent)
            : await this.loadState(home,saved.membership,session);
          if (applied) for (const row of action.expected) {
            const key='OPEN_QUANTITY:'+row.itemId;
            if (confirmed && fresh.versions[key] && (saved.versions?.[key] ?? 0)<fresh.versions[key])
              this.advanceFields(saved,'OPEN_QUANTITY',row.itemId,saved.versions?.[key] ?? 0,fresh.versions[key],change.order ?? 0);
          }
          remoteTrips=remote;
          Object.assign(saved,fresh);
          this.updateTrips(saved,remote);
          if (conflict) (saved.conflicts ??= []).push(change.name);
          saved.cards=saved.cards.filter(row=>row!==change && (!conflict || row.action.positionId!==action.positionId));
          await this.storage.write(saved);
          continue;
        }
        if ('field' in change) {
          const updated=await this.sendField(saved,change,session);
          if (updated) {
            remoteTrips=updated;
            this.updateTrips(saved,updated);
          }
          await this.storage.write(saved);
          continue;
        }
        const quantity = saved.trip.items.find(line => line.itemId === change.itemId)?.quantity ?? 0;
        if (quantity === change.quantity && !change.attempted) {
          notice = change.quantity ? 'Diese Menge ist bereits in deinem Korb.' : 'Haken zurückgenommen.';
        } else {
          if (change.conflict || (!change.attempted && (saved.trip.version !== change.version ||
              !saved.available.some(row => row.id === change.itemId && row.quantity >= change.quantity)))) {
            change.conflict = true;
            await this.storage.write(saved);
            continue;
          }
          try {
            change.eventId ??= this.uuid();
            change.attempted = true;
            await this.storage.write(saved);
            const result = await this.model.setTripQuantity(home, trip.id, change.itemId, change.quantity, change.version,
              change.eventId,saved.membership);
            session.check();
            const previousVersion = change.version;
            if (result.version === previousVersion+1) for (const next of saved.changes)
              if (!next.attempted && next.version === previousVersion) next.version = result.version;
            const transition=result.quantityTransition;
            if (transition) {
              const key='OPEN_QUANTITY:'+change.itemId;
              saved.versions ??= {};
              saved.versions[key]=Math.max(saved.versions[key] ?? 0,transition.version);
              this.advanceFields(saved,'OPEN_QUANTITY',change.itemId,transition.previousVersion,transition.version,change.order ?? 0);
            }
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
      this.revision=saved.revision;
      this.show({ ...empty, home, name: saved.name, conflicts:saved.conflicts ?? [],
        trips: remoteTrips.map(t => t.id === saved!.trip.id ? saved!.trip : t),
        items: saved.positions!.flatMap(p=>p.shares), groups:saved.groups ?? [], positions:saved.positions!,
        admin: !!saved.admin, changes: saved.changes, rejected: saved.rejected ?? [], notice });
    } catch (error) {
      session.check();
      if ([403, 404].includes((error as {status?: number})?.status ?? 0)) { await forget(); return; }
      this.retry = !!saved?.cards?.length || !!saved?.fields?.length || !!saved?.changes.some(change => !change.conflict);
      if (!connection(error) || !saved || this.trusted !== saved.membership || saved.home !== home) throw error;
      this.offline(saved);
    }
  }
}
