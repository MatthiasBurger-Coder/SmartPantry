import React, { useRef, useState } from 'react';

import { shoppingCards, stepQuantity } from '@smartpantry/api';
import { Icon } from './DashboardDemo';

export function ShoppingPositions({ title, add, trips = [], pick, locked, positions, model, homeId, admin, onWithdraw, reload }) {
  const [edit, setEdit] = useState(null);
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);
  const trigger = useRef(null);
  const positionRow = useRef(null);
  function finish() {
    setError('');
    setEdit(null);
    requestAnimationFrame(() => (trigger.current?.isConnected ? trigger.current : positionRow.current)?.focus());
  }
  async function save(event) {
    event.preventDefault();
    const value = new FormData(event.currentTarget).get('value');
    setBusy(true);
    setError('');
    try {
      if (edit.type === 'remove') await model.removeShoppingPosition(homeId, edit.id);
      else if (edit.type === 'name') await model.renameShoppingPosition(homeId, edit.id, value.trim(), edit.context);
      else await model.setOwnOpenQuantity(homeId, edit.id, Number(value), edit.context);
      await reload();
      finish();
    } catch (reason) {setError(reason.message || 'Die Position konnte nicht geändert werden.');}
    finally {setBusy(false);}
  }
  function start(button, change) {
    trigger.current = button;
    positionRow.current = button.closest('details').querySelector('summary');
    setEdit(change);
    setError('');
  }
  const [query, setQuery] = useState('');
  const [filter, setFilter] = useState('');
  const {cards, filters} = shoppingCards(positions, trips ?? [], query, filter);
  const disabled = busy || locked || !trips || !!edit;
  async function step(row, delta, context) {
    setBusy(true);
    setError('');
    try {
      await model.setOwnOpenQuantity(homeId, row.id, stepQuantity(row.open, delta), context);
      await reload();
    } catch (reason) { setError(reason.message || 'Menge konnte nicht geändert werden.'); }
    finally { setBusy(false); }
  }
  return <>
    <div className="list-heading">
      <div><h2>{title}</h2><span role="status">Gemeinsame Einkaufsliste · {cards.length} Artikel</span></div>
      {add}
    </div>
    <div className="list-tools">
      <input className="sp-input" type="search" aria-label="Artikel suchen" placeholder="Artikel suchen …"
        value={query} onChange={event => setQuery(event.target.value)} />
      {filters.map(([id,label]) => <button key={id} type="button" aria-pressed={filter === id}
        onClick={() => setFilter(id)}>{label}</button>)}
    </div>
    {error && !edit && <p role="alert">{error}</p>}
    {!positions.length ? <p>Die Gemeinschaftsliste ist leer.</p> : !cards.length && <p>Keine passenden Artikel.</p>}
    {trips && cards.map(position => <article className="shopping-card" key={position.id} aria-label={position.name}>
      <input type="checkbox" checked={position.checked} disabled={disabled}
        aria-label={position.name + ' · Anteil für meinen Einkauf auswählen'} onChange={() => pick(position)} />
      <details open>
        <summary><Icon name="cart" /> <strong>{position.name}</strong>
          <span className="quantity-badge">{position.open.toLocaleString('de-DE')} {position.unit}</span>
        </summary>
        {position.shares.map(row => {
          const who = row.ownerName ?? 'alle';
          const label = position.name + ' für ' + who;
          const amount = row.open.toLocaleString('de-DE');
          return <div key={row.id} className="share-line">
            <span className="share-avatar" aria-hidden="true">{(row.ownerName && Array.from(row.ownerName)[0]) ?? <Icon name="people" />}</span>
            <span>{row.ownerName ?? 'Für alle'} · Offene Menge: {amount} {row.unit}</span>
            {(admin || row.recipient !== 'MEMBER') && <div className="stepper">
              <button type="button" disabled={disabled || !row.open} aria-label={label + ' verringern'}
                onClick={() => step(row,-1,position.editContext)}>−</button>
              <button type="button" disabled={disabled} aria-label={label + ' · offene Menge ändern · ' + amount + ' ' + row.unit}
                onClick={event => start(event.currentTarget,{type:'quantity',id:row.id,name:label,context:position.editContext})}>{amount}</button>
              <button type="button" disabled={disabled || row.open >= 999999999} aria-label={label + ' erhöhen'}
                onClick={() => step(row,1,position.editContext)}>+</button>
            </div>}
            {row.recipient === 'SELF' && row.open > 0 && <button type="button" disabled={disabled}
              aria-label={'Auf private Liste · ' + label} onClick={() => onWithdraw({...row,quantity:row.open})}>Auf private Liste</button>}
          </div>;
        })}
        <footer className="profile-actions">
          <button type="button" disabled={disabled} aria-label={'Bezeichnung ändern · ' + position.name}
            onClick={event => start(event.currentTarget,{type:'name',id:position.id,name:position.name,context:position.editContext})}>
            <Icon name="pencil" /> Bezeichnung ändern</button>
          {(admin || position.shares.every(share => share.recipient !== 'MEMBER')) && <button type="button" disabled={disabled}
            aria-label={'Entfernen · ' + position.name}
            onClick={event => start(event.currentTarget,{type:'remove',id:position.id,name:position.name})}>
            <Icon name="trash" /> Entfernen</button>}
        </footer>
      </details>
    </article>)}
    {edit && <form key={edit.id} onSubmit={save}><fieldset disabled={busy}>
      <legend>{edit.name}</legend>
      {edit.type === 'remove' ? <p>Alle offenen Mengen dieser Position entfernen? Abgehakte Mengen bleiben im Einkauf.</p> :
        edit.type === 'name' ? <label>Gemeinsame Bezeichnung<input className="sp-input" autoFocus required
        name="value" defaultValue={edit.name} /></label> :
        <><label>Neue offene Menge<input className="sp-input" autoFocus required name="value" type="number"
          min="0" max="999999999.999" step=".001" /></label>
          <p>Mit 0 entfällt der offene Bedarf. Abgehakte Mengen bleiben im Einkauf.</p></>}
      {error && <p role="alert">{error}</p>}
      <div className="profile-actions"><button type="submit" className="sp-button">{edit.type === 'remove' ? 'Entfernen bestätigen' : 'Änderung speichern'}</button>
        <button type="button" autoFocus={edit.type === 'remove'} onClick={finish}>Abbrechen</button></div>
    </fieldset></form>}
  </>;
}

export function MatchChoice({ match, busy, onChoose, onCancel }) {
  const [id, setId] = useState(match.positions[0]?.id ?? '');
  if (match.retry) return <div className="profile-actions">
    <button className="sp-button" disabled={busy} onClick={() => onChoose(match.retry)}>Unverändert wiederholen</button>
    <button disabled={busy} onClick={onCancel}>Abbrechen</button>
  </div>;
  return <section aria-label="Passenden Artikel auswählen">
    <h3>„{match.input.name}“ ist bereits auf der Gemeinschaftsliste.</h3>
    {match.positions.length > 1 && <div><label htmlFor="match-position">Vorhandene Position</label>
      <select className="sp-input" id="match-position" value={id} onChange={event => setId(event.target.value)}>
        {match.positions.map((row,index) => <option value={row.id} key={row.id}>
          Position {index + 1} · {row.quantity.toLocaleString('de-DE')} {row.unit}
        </option>)}
      </select></div>}
    <div className="profile-actions">
      {id && <button className="sp-button" disabled={busy} onClick={() => onChoose({placement:'COMBINE',positionId:id})}>
        Menge zusammenfassen</button>}
      <button disabled={busy} onClick={() => onChoose({placement:'SEPARATE'})}>Separat hinzufügen</button>
      <button disabled={busy} onClick={onCancel}>Abbrechen</button>
    </div>
  </section>;
}
