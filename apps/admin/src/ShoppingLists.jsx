import React, { useEffect, useRef, useState } from 'react';
import { ShoppingTrips } from './ShoppingTrips';

export function ShoppingLists({ model, items, setItems, onCreate, initialShared }) {
  const [household, setHousehold] = useState(undefined);
  const [showShared, setShowShared] = useState(initialShared);
  const [shared, setShared] = useState(null);
  const [target, setTarget] = useState(null);
  const [adding, setAdding] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const [notice, setNotice] = useState('');
  const [refresh, setRefresh] = useState(0);
  const intent = useRef(null);
  useEffect(() => {
    let active = true;
    model.getHousehold().then(value => {
      if (active) {
        setHousehold(value);
        if (!value) setShowShared(false);
      }
    }).catch(() => { if (active) setError('Der Haushaltszustand konnte nicht geladen werden.'); });
    return () => { active = false; };
  }, [model]);
  useEffect(() => {
    if (!household || !showShared) return;
    let active = true;
    setShared(null);
    model.getSharedItems(household.id).then(value => {
      if (active) setShared(value);
    }).catch(() => { if (active) setError('Die Gemeinschaftsliste konnte nicht geladen werden.'); });
    return () => { active = false; };
  }, [model, household, showShared, refresh]);
  function choose(sharedView) {
    setShowShared(sharedView);
    setAdding(false);
    setTarget(null);
    setError('');
    setNotice('');
    intent.current = null;
  }
  async function move() {
    if (busy) return;
    setBusy(true);
    setError('');
    try {
      if (target.back) await model.withdrawItem(household.id, target.id);
      else await model.shareItem(household.id, target.id);
      setItems(await model.getPrivateItems());
      setTarget(null);
      setNotice(target.back ? 'Der Artikel ist wieder privat.' : 'Der Artikel wurde geteilt.');
      setRefresh(n => n + 1);
    } catch (reason) { setError(reason.message || 'Die Änderung konnte nicht bestätigt werden.'); }
    finally { setBusy(false); }
  }
  async function addShared(event) {
    event.preventDefault();
    if (busy) return;
    const form = event.currentTarget;
    const fields = new FormData(form);
    const name = fields.get('name').trim();
    const unit = fields.get('unit').trim();
    if (!name || !unit || [...name].length > 120 || [...unit].length > 32) {
      setError('Bitte prüfe Artikelname (bis 120 Zeichen) und Einheit (bis 32 Zeichen).');
      return;
    }
    setBusy(true);
    setError('');
    try {
      intent.current ??= model.sharedItemCreation(household.id, {name, unit,
        quantity: Number(fields.get('quantity')), recipient: fields.get('recipient')});
      await intent.current();
      setItems(await model.getPrivateItems());
      intent.current = null;
      setAdding(false);
      setNotice('Artikel in der Gemeinschaftsliste gespeichert.');
      setRefresh(n => n + 1);
    } catch (reason) { setError(reason.message || 'Speichern fehlgeschlagen.'); }
    finally { setBusy(false); }
  }
  const visible = showShared ? shared : items;
  return <>
    {household && <div role="group" aria-label="Liste auswählen" className="profile-actions">
      <button type="button" aria-pressed={!showShared} disabled={busy} onClick={() => choose(false)}>Persönlich</button>
      <button type="button" aria-pressed={showShared} disabled={busy} onClick={() => choose(true)}>Gemeinschaftsliste</button>
    </div>}
    {error && <p role="alert">{error}</p>}
    {notice && <p role="status">{notice}</p>}
    <h2>{showShared ? household?.name ?? 'Gemeinschaftsliste' : 'Persönliche Artikel'}</h2>
    {!visible ? <p role="status">Liste wird geladen …</p> : visible.length === 0 ?
      <p>{showShared ? 'Die Gemeinschaftsliste ist leer.' : 'Deine persönliche Einkaufsliste ist leer.'}</p> :
      <ul>{visible.map(item => <li key={item.id}>
        <strong>{item.name}</strong> · {item.quantity.toLocaleString('de-DE')} {item.unit}
        <p>{showShared ? (item.recipient === 'ALL' ? 'Für alle' : 'Für ' + item.ownerName) :
          item.householdName ?? 'Privat'}</p>
        {!showShared && item.privateNote && <p>Private Notiz: {item.privateNote}</p>}
        {household && (!showShared || item.recipient === 'SELF') &&
          <button type="button" disabled={busy} onClick={() => {
            setTarget({...item, back: showShared || Boolean(item.householdId)}); setError(''); setNotice('');
          }}>{showShared || item.householdId ? 'Zurück auf meine private Liste' : 'Auf die Gemeinschaftsliste verschieben'}</button>}
      </li>)}</ul>}
    {target && <section aria-label="Verschieben bestätigen"><h3>{target.name}</h3>
      <p>{target.back ? 'Diesen eigenen Anteil zurück in deine private Liste verschieben?' :
        'Diesen Artikel mit „' + household.name + '“ teilen? Deine private Notiz bleibt bei dir.'}</p>
      <p>{target.quantity.toLocaleString('de-DE')} {target.unit}</p>
      <div className="profile-actions"><button className="sp-button" disabled={busy} onClick={move}>Verschieben bestätigen</button>
        <button disabled={busy} onClick={() => setTarget(null)}>Abbrechen</button></div>
    </section>}
    {adding ? <form onSubmit={addShared} onChange={() => {intent.current = null; setError('');}}>
      <fieldset disabled={busy}><legend>Gemeinsamen Artikel hinzufügen</legend>
        <label>Artikelname<input autoFocus className="sp-input" name="name" required /></label>
        <label>Menge<input className="sp-input" name="quantity" type="number" min=".001" max="999999999.999"
          step=".001" defaultValue="1" required /></label>
        <label>Einheit<input className="sp-input" name="unit" required /></label>
        <div><label htmlFor="shared-recipient">Bedarf</label>
          <select id="shared-recipient" name="recipient" className="sp-input" defaultValue="SELF">
            <option value="SELF">Für mich</option><option value="ALL">Für alle</option>
          </select></div>
        <div className="profile-actions"><button className="sp-button" type="submit">Hinzufügen</button>
          <button type="button" onClick={() => {setAdding(false); intent.current = null;}}>Abbrechen</button></div>
      </fieldset>
    </form> : <button type="button" className="sp-button" disabled={busy || (showShared && !household)}
      onClick={showShared ? () => {setAdding(true); setError(''); setNotice('');} : onCreate}>
      {showShared ? 'Gemeinsamen Artikel hinzufügen' : 'Privaten Artikel hinzufügen'}</button>}
    {showShared && household && shared && <ShoppingTrips model={model} householdId={household.id} items={shared}
      refreshLists={async () => {
        const [personal, common] = await Promise.all([model.getPrivateItems(), model.getSharedItems(household.id)]);
        setItems(personal);
        setShared(common);
      }} />}
  </>;
}
