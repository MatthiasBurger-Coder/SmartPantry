import React, { useRef, useState } from 'react';
import { correctCard, shoppingCards, takeCard } from '@smartpantry/api';
import { ArticleSummary } from './ShoppingCardParts';

export function ShoppingTrips({model, householdId, state, reload, failed, offline, children}) {
  const { trips, positions, membershipId } = state;
  const { baskets } = shoppingCards(positions,trips,'','');
  const mine = trips.find(t => t.mine && t.items.length);
  const [draft,setDraft] = useState(null);
  const [busy,setBusy] = useState(false);
  const [error,setError] = useState('');
  const [notice,setNotice] = useState('');
  const anchor = useRef(null);
  const sending = useRef(false);
  const locked = busy || offline;
  function cancel() {
    setDraft(null);
    setError('');
    requestAnimationFrame(() => anchor.current?.querySelector('input[type=search]')?.focus());
  }
  async function run(work,success) {
    if (sending.current || locked) return;
    sending.current = true;
    setBusy(true);
    setError('');
    setNotice('');
    try {
      await work();
      await reload();
      cancel();
      setNotice(success);
    } catch (reason) {
      if ([404,409].includes(reason.status)) cancel();
      setError(reason.message);
      await failed(reason);
    } finally {
      sending.current = false;
      setBusy(false);
    }
  }
  const apply = input => model.applyShoppingCard(householdId,{...input,membershipId,eventId:crypto.randomUUID()});
  function submit(event) {
    event.preventDefault();
    const {trip,basket,clear} = draft;
    if (clear) return run(() => model.discardTrip(householdId,trip.id,trip.version),'Korb geleert.');
    const form = new FormData(event.currentTarget);
    const lines = (basket?.lines ?? trip.items).map(row => ({itemId:row.itemId,quantity:Number(form.get(row.itemId))}));
    if (basket) return run(() => apply(correctCard(basket,lines)),'Mengen im Korb gespeichert.');
    const selected = lines.filter(row => row.quantity > 0);
    if (!selected.length) return setError('Gib mindestens eine gekaufte Menge ein oder leere den Korb.');
    return run(() => model.completeTrip(householdId,trip.id,trip.version,selected),'Dein Einkauf ist abgeschlossen.');
  }
  return <div ref={anchor}>
    {children(trips,card => run(() => apply(takeCard(card)),card.name + ' in den Korb gelegt.'),locked || !!draft)}
    {notice && <p role="status">{notice}</p>}
    {error && <p role="alert">{error}</p>}
    {!!baskets.length && <section aria-label="Einkaufskorb" className="shopping-basket">
      <h2>Einkaufskorb</h2>
      {baskets.map(b => <article key={b.trip.id+b.position.id} className="shopping-card"
        aria-label={b.position.name + ' im Korb von ' + b.trip.shopperName}>
        <span aria-hidden="true">✓</span>
        <details open>
          <ArticleSummary name={b.position.name} quantity={b.quantity} unit={b.position.unit} />
          <strong>Im Korb von {b.trip.shopperName}</strong>
          {b.lines.map(row => <div key={row.itemId} className="share-line">
            Für {row.ownerName ?? 'alle'} · {row.quantity.toLocaleString('de-DE')} {row.unit}
          </div>)}
          {b.trip.mine && <footer className="profile-actions">
            <button disabled={locked || !!draft} onClick={() => setDraft({basket:b,trip:b.trip})}>Menge korrigieren</button>
            <button disabled={locked || !!draft} onClick={() => run(() => apply(correctCard(b)),b.position.name + ' zurückgelegt.')}>Entfernen</button>
          </footer>}
        </details>
      </article>)}
      {mine && !draft && <div className="profile-actions">
        <button className="sp-button" disabled={locked} onClick={() => setDraft({trip:mine})}>Einkauf abschließen</button>
        <button disabled={locked} onClick={() => setDraft({trip:mine,clear:true})}>Korb leeren</button>
      </div>}
    </section>}
    {draft && <form onSubmit={submit}><fieldset disabled={busy}>
      <legend>{draft.clear ? 'Alle eigenen Haken freigeben?' : draft.basket ? 'Menge korrigieren' : 'Einkauf prüfen'}</legend>
      {!draft.clear && <p>Trage ein, wie viel du behältst. Der Rest bleibt offen.</p>}
      {!draft.clear && (draft.basket?.lines ?? draft.trip.items).map((row,index) =>
        <label key={row.itemId}>{row.name} für {row.ownerName ?? 'alle'} ({row.unit})
          <input className="sp-input" type="number" autoFocus={!index} min="0" max={row.quantity} step=".001"
            required name={row.itemId} defaultValue={row.quantity} />
        </label>)}
      <div className="profile-actions">
        <button type="submit" disabled={offline}>{draft.clear ? 'Leeren bestätigen' : draft.basket ? 'Menge speichern' : 'Fertig'}</button>
        <button type="button" autoFocus={!!draft.clear} onClick={cancel}>Abbrechen</button>
      </div>
    </fieldset></form>}
  </div>;
}
