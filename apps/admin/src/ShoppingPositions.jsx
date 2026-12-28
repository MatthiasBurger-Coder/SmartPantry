import React, { useRef, useState } from 'react';

export function ShoppingPositions({ positions, model, homeId, admin, onWithdraw, reload }) {
  const [edit, setEdit] = useState(null);
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);
  const trigger = useRef(null);
  const positionRow = useRef(null);
  function finish() {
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
  return <>
    <ul>{positions.map(position => <li key={position.id}><details open={position.shares.length === 1}>
      <summary><strong>{position.name}</strong> · {position.quantity.toLocaleString('de-DE')} {position.unit}</summary>
      {position.shares.map(share => <div key={share.id}>
        <p><strong>{share.recipient === 'ALL' ? 'Für alle' : 'Für ' + share.ownerName}</strong> ·
          {' '}{share.quantity.toLocaleString('de-DE')} {share.unit}</p>
        {(admin || share.recipient !== 'MEMBER') && <div className="profile-actions">
          <button type="button" disabled={busy} onClick={event => start(event.currentTarget,{type:'quantity',id:share.id,name:position.name,context:position.editContext})}>
            {share.recipient === 'SELF' ? 'Eigene offene Menge ändern' : 'Offene Menge für ' + (share.ownerName ?? 'alle') + ' ändern'}</button>
          {share.recipient === 'SELF' && <button type="button" disabled={busy} onClick={() => onWithdraw(share)}>Zurück auf meine private Liste</button>}
        </div>}
      </div>)}
      <button type="button" disabled={busy} onClick={event => start(event.currentTarget,{type:'name',id:position.id,name:position.name,context:position.editContext})}>
        Gemeinsame Bezeichnung ändern</button>
      {(admin || position.shares.every(share => share.recipient !== 'MEMBER')) && <button type="button" disabled={busy}
        onClick={event => start(event.currentTarget,{type:'remove',id:position.id,name:position.name})}>Position entfernen</button>}
    </details></li>)}</ul>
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
