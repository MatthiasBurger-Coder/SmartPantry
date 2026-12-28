import React, { useEffect, useEffectEvent, useRef, useState } from 'react';
import { ShoppingTrips } from './ShoppingTrips';
import { MatchChoice, ShoppingPositions } from './ShoppingPositions';

export function ShoppingLists({ model, items, setItems, onCreate, showShared, selectedHome, selectList }) {
  const [household, setHousehold] = useState(undefined);
  const [shared, setShared] = useState(null);
  const [target, setTarget] = useState(null);
  const [match, setMatch] = useState(null);
  const [adding, setAdding] = useState(false);
  const [recipients, setRecipients] = useState(null);
  const [assigned, setAssigned] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const [notice, setNotice] = useState('');
  const intent = useRef(null);
  const moveTrigger = useRef(null);
  const addTrigger = useRef(null);
  const receiveHousehold = useEffectEvent(value => {
    setHousehold(value);
    if (!showShared) return;
    if (!value || (selectedHome && selectedHome !== value.id)) selectList(false);
    else if (!selectedHome) selectList(true, value.id);
  });
  function denied() {
    setHousehold(null);
    setShared(null);
    selectList(false);
    setError('Die Gemeinschaftsliste ist nicht mehr verfügbar.');
  }
  const rejectLoad = useEffectEvent((reason, message) => {
    if ([403,404].includes(reason.status)) denied();
    else setError(message);
  });
  useEffect(() => {
    let active = true;
    model.getHousehold().then(value => {
      if (active) receiveHousehold(value);
    }).catch(reason => { if (active) rejectLoad(reason, 'Der Haushaltszustand konnte nicht geladen werden.'); });
    return () => { active = false; };
  }, [model]);
  useEffect(() => {
    if (!household || !showShared || selectedHome !== household.id) return;
    let active = true;
    setShared(null);
    model.getShoppingPositions(household.id).then(value => {
      if (active) setShared(value);
    }).catch(reason => { if (active) rejectLoad(reason, 'Die Gemeinschaftsliste konnte nicht geladen werden.'); });
    return () => { active = false; };
  }, [model, household, showShared, selectedHome]);
  function choose(sharedView) {
    if (!sharedView) setShared(null);
    selectList(sharedView, sharedView ? household.id : undefined);
    setAdding(false);
    setAssigned(false);
    setTarget(null);
    setMatch(null);
    setError('');
    setNotice('');
    intent.current = null;
  }
  async function reload() {
    const [personal, common] = await Promise.all([model.getPrivateItems(), model.getShoppingPositions(household.id)]);
    setItems(personal);
    setShared(common);
  }
  function prepareMove(item, back) {
    moveTrigger.current = document.activeElement;
    intent.current = null;
    setTarget({...item,back});
    setMatch(null);
    setError('');
    setNotice('');
  }
  function cancelMove() {
    setMatch(null);
    setTarget(null);
    setAdding(false);
    intent.current = null;
    requestAnimationFrame(() => (moveTrigger.current?.isConnected ? moveTrigger.current : addTrigger.current)?.focus());
  }
  async function commit(input, source, choice) {
    if (busy) return;
    setBusy(true);
    setError('');
    try {
      if (!intent.current) {
        if (source?.back) intent.current = model.withdrawal(household.id, source.id);
        else if (source) intent.current = () => model.shareItem(household.id, source.id, choice);
        else intent.current = model.sharedItemCreation(household.id, {...input, ...choice});
      }
      await intent.current();
      await reload();
      intent.current = null;
      setTarget(null);
      setMatch(null);
      setAdding(false);
      setNotice(source?.back ? 'Offener Anteil privat übernommen.' :
        source ? 'Der Artikel wurde geteilt.' : 'Artikel in der Gemeinschaftsliste gespeichert.');
    } catch (reason) {
      if (reason.code === 'MATCH_FOUND') {
        intent.current = null;
        try {
          const positions = (await model.getShoppingPositions(household.id)).filter(position =>
            position.name.toLowerCase() === input.name.toLowerCase() && position.unit === input.unit);
          setMatch({input,source,positions});
        } catch {setError('Die passenden Positionen konnten nicht geladen werden.');}
      } else {
        if (match && choice) setMatch({...match,retry:choice});
        setError(reason.message || 'Die Änderung konnte nicht bestätigt werden.');
      }
    }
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
    const recipient = fields.get('recipient');
    const assignment = recipient === 'MEMBER' ? {membershipId:fields.get('membershipId')} : {};
    if (recipient === 'MEMBER' && !assignment.membershipId) return;
    await commit({name,unit,quantity:Number(fields.get('quantity')),recipient,...assignment});
  }
  async function selectRecipient(value) {
    setAssigned(value === 'MEMBER');
    if (value !== 'MEMBER') return;
    setRecipients(null);
    try {
      const details = await model.getHouseholdMembers();
      if (details.id === household.id) setRecipients(details.members.filter(member => member.id !== details.membershipId));
    } catch {setError('Die Haushaltsmitglieder konnten nicht geladen werden.');}
  }
  const visible = showShared ? shared : items;
  return <>
    {household && <div role="group" aria-label="Liste auswählen" className="profile-actions">
      <button type="button" aria-pressed={!showShared} disabled={busy} onClick={() => choose(false)}>Persönlich</button>
      <button type="button" aria-pressed={showShared} disabled={busy} onClick={() => choose(true)}>Gemeinschaftsliste</button>
    </div>}
    {error && (!adding || match) && <p role="alert">{error}</p>}
    {notice && <p role="status">{notice}</p>}
    {!showShared && <h2>Persönliche Artikel</h2>}
    {!visible ? <p role="status">Liste wird geladen …</p> : !showShared && (visible.length === 0 ?
      <p>Deine persönliche Einkaufsliste ist leer.</p> : <ul>{visible.map(item => <li key={item.id}>
        <strong>{item.name}</strong> · {item.quantity.toLocaleString('de-DE')} {item.unit}
        <p>{item.householdName ?? 'Privat'}</p>
        {item.privateNote && <p>Private Notiz: {item.privateNote}</p>}
        {household && <button type="button" disabled={busy} onClick={() => prepareMove(item,Boolean(item.householdId))}>
          {item.householdId ? 'Zurück auf meine private Liste' : 'Auf die Gemeinschaftsliste verschieben'}</button>}
      </li>)}</ul>)}
    {match && <MatchChoice match={match} busy={busy} onChoose={choice => commit(match.input, match.source, choice)}
      onCancel={cancelMove} />}
    {!match && target && <section aria-label="Verschieben bestätigen"><h3>{target.name}</h3>
      <p>{target.back ? 'Diesen eigenen Anteil zurück in deine private Liste verschieben?' :
        'Diesen Artikel mit „' + household.name + '“ teilen? Deine private Notiz bleibt bei dir.'}</p>
      <p>{target.quantity.toLocaleString('de-DE')} {target.unit}</p>
      <div className="profile-actions"><button className="sp-button" disabled={busy}
        onClick={() => commit(target,target)}>Verschieben bestätigen</button>
        <button autoFocus disabled={busy} onClick={cancelMove}>Abbrechen</button></div>
    </section>}
    {!match && (adding ? <dialog className="shared-dialog" aria-label="Gemeinsamen Artikel hinzufügen"
      ref={node => {
        if (!node || node.open) return;
        if (node.showModal) node.showModal();
        else node.open = true;
      }}
      onCancel={event => {event.preventDefault(); if (!busy) cancelMove();}}>
      {error && <p role="alert">{error}</p>}
      <form onSubmit={addShared} onChange={() => {intent.current = null; setError('');}}>
      <fieldset disabled={busy}><legend>Gemeinsamen Artikel hinzufügen</legend>
        <label>Artikelname<input autoFocus className="sp-input" name="name" required /></label>
        <label>Menge<input className="sp-input" name="quantity" type="number" min=".001" max="999999999.999"
          step=".001" defaultValue="1" required /></label>
        <label>Einheit<input className="sp-input" name="unit" required /></label>
        <div><label htmlFor="shared-recipient">Bedarf</label>
          <select id="shared-recipient" name="recipient" className="sp-input" defaultValue="SELF"
            onChange={event => selectRecipient(event.target.value)}>
            <option value="SELF">Für mich</option><option value="ALL">Für alle</option><option value="MEMBER">Für ein Mitglied</option>
          </select></div>
        {assigned && <label>Für welches Mitglied?<select className="sp-input" name="membershipId" defaultValue="" required>
          <option value="">{recipients?.length === 0 ? 'Keine weiteren Mitglieder' : 'Mitglied auswählen'}</option>
          {recipients?.map(member => <option key={member.id} value={member.id}>{member.displayName}</option>)}
        </select></label>}
        <div className="profile-actions"><button className="sp-button" type="submit" disabled={assigned && !recipients?.length}>Hinzufügen</button>
          <button type="button" onClick={cancelMove}>Abbrechen</button></div>
      </fieldset>
    </form></dialog> : !showShared && <button type="button" className="sp-button" disabled={busy} onClick={onCreate}>
      Privaten Artikel hinzufügen</button>)}
    {showShared && household && shared && <ShoppingTrips key={household.id} model={model} householdId={household.id} onDenied={denied}
      items={shared.flatMap(position => position.shares)} refreshLists={reload}>
      {(trips, pick, locked) => <ShoppingPositions positions={shared} model={model} homeId={household.id}
        title={household.name} trips={trips} pick={pick} locked={locked || busy || adding || !!target || !!match}
        admin={household.role === 'ADMIN'} onWithdraw={item => prepareMove(item,true)} reload={reload}
        add={<button type="button" ref={addTrigger} className="sp-button" disabled={busy || adding || !!target || !!match}
          onClick={event => {moveTrigger.current = event.currentTarget; setAssigned(false); setAdding(true); setError(''); setNotice('');}}>
          <span aria-hidden="true">+ </span>Gemeinsamen Artikel hinzufügen</button>} />}
    </ShoppingTrips>}
  </>;
}
