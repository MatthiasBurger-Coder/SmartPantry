import React, { useEffect, useId, useLayoutEffect, useRef, useState } from 'react';

const amount = value => value.toLocaleString('de-DE', {maximumFractionDigits: 3});
const recipient = item => item.ownerName ?? 'alle';
const thousandths = value => Math.round(value * 1000);

export function ShoppingTrips({ model, householdId, items, refreshLists, children, onDenied }) {
  const [trips, setTrips] = useState(null);
  const [activation, setActivation] = useState(null);
  const scope = activation?.position;
  const cancelSelection = useRef(null);
  const selectionTitle = useId();
  useLayoutEffect(() => {
    if (!activation) return;
    const target = cancelSelection.current;
    target.focus({preventScroll:true});
    target.scrollIntoView?.({block:'center'});
  }, [activation]);
  const choices = scope ? items.filter(row => scope.shares.some(share => share.id === row.id)) : items;
  const [selected, setSelected] = useState('');
  const [review, setReview] = useState(null);
  const [excluded, setExcluded] = useState([]);
  const [discard, setDiscard] = useState(false);
  const [error, setError] = useState('');
  const [notice, setNotice] = useState('');
  const [busy, setBusy] = useState(false);
  const [attempt, setAttempt] = useState(0);
  const startIntent = useRef(null);
  const finishIntent = useRef(null);
  const reviewTrigger = useRef(null);
  function cancelReview() {
    clearDraft();
    requestAnimationFrame(() => reviewTrigger.current?.focus());
  }
  useEffect(() => {
    let active = true;
    model.getShoppingTrips(householdId).then(value => {
      if (active) setTrips(value);
    }).catch(reason => {
      if (!active) return;
      if (onDenied && [403,404].includes(reason.status)) onDenied();
      else setError('Die offenen Einkäufe konnten nicht geladen werden.');
    });
    return () => {active = false;};
  }, [model, householdId, attempt]);
  const mine = trips?.find(trip => trip.mine);
  const item = items.find(row => row.id === selected);
  const ownQuantity = mine?.items.find(row => row.itemId === selected)?.quantity ?? 0;
  const others = (trips ?? []).filter(trip => !trip.mine);
  const taken = others.flatMap(trip => trip.items.filter(row => row.itemId === selected)
    .map(row => ({name:trip.shopperName, quantity:row.quantity})));
  const max = item ? Math.max(0, thousandths(item.quantity) -
    taken.reduce((sum, row) => sum + thousandths(row.quantity), 0)) / 1000 : 0;

  function clearDraft() {
    setActivation(null);
    setReview(null);
    setExcluded([]);
    finishIntent.current = null;
    setDiscard(false);
    setSelected('');
  }
  async function run(action) {
    if (busy) return;
    setBusy(true);
    setError('');
    setNotice('');
    try { await action(); }
    catch (reason) {
      setError(reason.message || 'Die Änderung konnte nicht bestätigt werden.');
      if (reason.status === 409) {
        clearDraft();
        startIntent.current = null;
        try {
          const [current] = await Promise.all([model.getShoppingTrips(householdId), refreshLists()]);
          setTrips(current);
        } catch { setTrips(null); }
      }
    }
    finally { setBusy(false); }
  }
  async function start() {
    startIntent.current ??= model.shoppingTripCreation(householdId);
    const trip = await startIntent.current();
    startIntent.current = null;
    setTrips(current => [...current.filter(other => other.id !== trip.id), trip]);
    setNotice('Dein Einkauf ist geöffnet.');
  }
  async function saveQuantity(quantity) {
    const updated = await model.setTripQuantity(householdId, mine.id, item.id, quantity, mine.version);
    setTrips(current => current.map(trip => trip.id === updated.id ? updated : trip));
    if (scope) clearDraft();
    if (updated.notice === 'ALREADY_MARKED') {
      setNotice('Diese Menge ist bereits in deinem Korb.');
    } else {
      setNotice(quantity > 0 ? 'Menge im eigenen Einkauf gespeichert.' : 'Haken zurückgenommen.');
    }
  }
  async function finish(event) {
    event.preventDefault();
    const fields = new FormData(event.currentTarget);
    const confirmed = review.items.filter(row => fields.has('include-' + row.itemId))
      .map(row => ({itemId:row.itemId, quantity:Number(fields.get('qty-' + row.itemId))}));
    if (!confirmed.length) {setError('Bitte wähle mindestens eine gekaufte Menge.'); return;}
    await run(async () => {
      // Gleiche Auswahl und Versionsnummer bei Antwortverlust erneut bestätigen.
      finishIntent.current ??= {version:review.version, items:confirmed};
      const {version, items} = finishIntent.current;
      await model.completeTrip(householdId, mine.id, version, items);
      clearDraft();
      setTrips(current => current.filter(trip => trip.id !== mine.id));
      setNotice('Dein Einkauf ist abgeschlossen.');
      await refreshLists();
    });
  }
  return <>
    {children?.(trips, position => {
      clearDraft();
      // Auch dieselbe Karte löst bei jeder Aktivierung eine neue Fokusübergabe aus.
      setActivation({position});
      setError('');
      setNotice('');
    }, busy || !!review || discard)}
    <section aria-label="Einkäufe">
    <h3>Einkäufe</h3>
    {trips?.length === 0 && <p>Noch keine Einkäufe.</p>}
    {scope && <div className="profile-actions">
      <strong id={selectionTitle}>{scope.name} · Anteil auswählen</strong>
      <button type="button" ref={cancelSelection} aria-describedby={selectionTitle} disabled={busy} onClick={clearDraft}>Abbrechen</button>
    </div>}
    {error && <p role="alert">{error}</p>}
    {notice && <p role="status">{notice}</p>}
    {trips === null ? !error && <p role="status">Einkäufe werden geladen …</p> : <>
      {others.map(trip => <div key={trip.id}>
        <h4>Einkauf von {trip.shopperName}</h4>
        {trip.items.length ? trip.items.map(row => <p key={row.itemId}>
          {row.name} · {amount(row.quantity)} {row.unit} für {recipient(row)} · von {trip.shopperName} abgehakt
        </p>) : <p>Noch keine Mengen im Korb.</p>}
      </div>)}
      {!mine ? <button type="button" className="sp-button" disabled={busy} onClick={() => run(start)}>
        Einkauf starten</button> : <>
        <h4>Mein Einkauf</h4>
        {mine.items.length === 0 ? <p>Dein Korb ist leer.</p> : mine.items.map(row => <p key={row.itemId}>
          {row.name} · {amount(row.quantity)} {row.unit} für {recipient(row)} · von dir abgehakt
        </p>)}
        {review ? <form onSubmit={finish} onChange={() => {finishIntent.current = null;}}>
          <fieldset disabled={busy}><legend>Auswahl prüfen</legend>
            {review.items.map(row => <div className="trip-review-item" key={row.itemId}>
              <label><input type="checkbox" autoFocus={row === review.items[0]} name={'include-' + row.itemId} checked={!excluded.includes(row.itemId)}
                onChange={event => {
                  const include = event.target.checked;
                  setExcluded(current => include ? current.filter(id => id !== row.itemId) : [...current, row.itemId]);
                }} />{' '}
                {row.name} für {recipient(row)} abschließen</label>
              <label>Gekaufte Menge · {row.name} für {recipient(row)}
                <input className="sp-input" type="number" step=".001" min=".001" max={row.quantity}
                  defaultValue={row.quantity} name={'qty-' + row.itemId} disabled={excluded.includes(row.itemId)} required /></label>
            </div>)}
            <p>Die bestätigten Mengen werden archiviert. Übrige Mengen bleiben offen.</p>
            <div className="profile-actions"><button type="submit" className="sp-button">Fertig</button>
              <button type="button" onClick={cancelReview}>Abbrechen</button></div>
          </fieldset>
        </form> : discard ? <div>
          <p>Alle Haken deines Einkaufs freigeben?</p>
          <button type="button" disabled={busy} onClick={() => run(async () => {
            await model.discardTrip(householdId, mine.id);
            setTrips(current => current.filter(trip => trip.id !== mine.id));
            clearDraft();
            setNotice('Einkauf verworfen. Die Mengen stehen wieder zur Verfügung.');
          })}>Verwerfen bestätigen</button>
          <button type="button" disabled={busy} onClick={clearDraft}>Abbrechen</button>
        </div> : <>
          <label htmlFor="trip-item">Artikel und Empfänger</label>
          <select className="sp-input" id="trip-item" value={selected} disabled={busy}
            onChange={event => {setSelected(event.target.value); setError(''); setNotice('');}}>
            <option value="">Bitte auswählen</option>
            {choices.map(row => <option key={row.id} value={row.id}>
              {row.name} · für {recipient(row)} · {amount(row.quantity)} {row.unit}
            </option>)}
          </select>
          {item && <form key={item.id + ':' + ownQuantity + ':' + max} onSubmit={event => {
            event.preventDefault();
            const value = Number(new FormData(event.currentTarget).get('quantity'));
            run(() => saveQuantity(value));
          }}>
            <fieldset disabled={busy}><legend>Menge für {recipient(item)} zuordnen</legend>
              {taken.map((row,index) => <p key={index}>{row.name} hat {amount(row.quantity)} {item.unit} im Korb.</p>)}
              <p>Für deinen Korb verfügbar: {amount(max)} {item.unit}.</p>
              {max > 0 && <label>Menge in meinem Korb<input className="sp-input" type="number" name="quantity"
                step=".001" min=".001" max={max} required defaultValue={ownQuantity || Math.min(1, max)} /></label>}
              <div className="profile-actions">
                {max > 0 && <button className="sp-button" type="submit">Menge im Korb speichern</button>}
                {ownQuantity > 0 && <button type="button" onClick={() => run(() => saveQuantity(0))}>Haken zurücknehmen</button>}
              </div>
            </fieldset>
          </form>}
          <div className="profile-actions">
            {mine.items.length > 0 && <button className="sp-button" type="button" disabled={busy} ref={reviewTrigger}
              onClick={() => {setError(''); setReview(mine);}}>Einkauf abschließen</button>}
            <button type="button" disabled={busy} onClick={() => setDiscard(true)}>Einkauf verwerfen</button>
          </div>
        </>}
      </>}
    </>}
    <button type="button" disabled={busy} onClick={() => {
      clearDraft(); setTrips(null); setNotice(''); setError(''); setAttempt(n => n + 1);
    }}>Einkäufe aktualisieren</button>
  </section></>;
}
