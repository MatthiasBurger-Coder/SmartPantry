import { ArticleSummary, ListHeader } from './ShoppingCardParts';
import { Icon } from './DashboardDemo';
import React, { useEffect, useRef, useState } from 'react';
import { useShoppingState } from './useShoppingState';
import { ShoppingTrips } from './ShoppingTrips';
import { MatchChoice, ShoppingPositions } from './ShoppingPositions';

export function ShoppingLists({ model, items, setItems, onCreate, initialShared, showShared: sharedView, selectedHome, selectList }) {
  const [household, setHousehold] = useState(undefined);
  const [localShared, setShowShared] = useState(initialShared);
  const showShared = sharedView ?? localShared;
  const {state,offline,reload:sync,failed} = useShoppingState(model,showShared && household?.id,() => {
    setHousehold(null);
    choose(false);
    setError('Die Gemeinschaftsliste ist nicht mehr verfügbar.');
  });
  const shared = state?.positions;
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
  useEffect(() => {
    let active = true;
    model.getHousehold().then(value => {
      if (active) {
        if (selectedHome && selectedHome !== value?.id) return choose(false);
        setHousehold(value);
        if (!value) choose(false);
        else if (showShared) selectList?.(true,value.id);
      }
    }).catch(() => { if (active) setError('Der Haushaltszustand konnte nicht geladen werden.'); });
    return () => { active = false; };
  }, [model]);
  function choose(sharedView) {
    selectList?.(sharedView,sharedView ? household.id : undefined);
    setShowShared(sharedView);
    setAdding(false);
    setAssigned(false);
    setTarget(null);
    setMatch(null);
    setError('');
    setNotice('');
    intent.current = null;
  }
  async function reload() {
    const [personal] = await Promise.all([model.getPrivateItems(),sync()]);
    setItems(personal);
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
    if (busy || offline) return;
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
      await failed(reason);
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
    {offline && !adding && <p role="alert">Kein Abgleich. Änderungen sind gesperrt. <button onClick={sync}>Erneut versuchen</button></p>}
    {notice && <p role="status">{notice}</p>}
    {!visible ? <p role="status">Liste wird geladen …</p> : !showShared &&
      <PersonalItems items={items} household={household} locked={busy || !!target || !!match}
        onCreate={onCreate} onMove={prepareMove} />}
    {match && <MatchChoice match={match} busy={busy || offline} onChoose={choice => commit(match.input, match.source, choice)}
      onCancel={cancelMove} />}
    {!match && target && <section aria-label="Verschieben bestätigen"><h3>{target.name}</h3>
      <p>{target.back ? 'Diesen eigenen Anteil zurück in deine private Liste verschieben?' :
        'Diesen Artikel mit „' + household.name + '“ teilen? Deine private Notiz bleibt bei dir.'}</p>
      <p>{target.quantity.toLocaleString('de-DE')} {target.unit}</p>
      <div className="profile-actions"><button className="sp-button" disabled={busy || offline}
        onClick={() => commit(target,target)}>Verschieben bestätigen</button>
        <button autoFocus disabled={busy} onClick={cancelMove}>Abbrechen</button></div>
    </section>}
    {!match && adding && <dialog className="shared-dialog" aria-label="Gemeinsamen Artikel hinzufügen"
      ref={node => {
        if (!node || node.open) return;
        if (node.showModal) node.showModal();
        else node.open = true;
      }}
      onCancel={event => {event.preventDefault(); if (!busy) cancelMove();}}>
      {error && <p role="alert">{error}</p>}
      {offline && <p role="alert">Kein Abgleich. Entwurf bleibt erhalten. <button onClick={sync}>Erneut versuchen</button></p>}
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
        <div className="profile-actions"><button className="sp-button" type="submit" disabled={offline || (assigned && !recipients?.length)}>Hinzufügen</button>
          <button type="button" onClick={cancelMove}>Abbrechen</button></div>
      </fieldset>
    </form></dialog>}
    {showShared && household && shared && <ShoppingTrips key={household.id} model={model} householdId={household.id}
      state={state} reload={sync} failed={failed} offline={offline}>
      {(trips, pick, locked) => <ShoppingPositions positions={shared} model={model} homeId={household.id}
        title={household.name} trips={trips} pick={pick} locked={locked || busy || adding || !!target || !!match}
        admin={household.role === 'ADMIN'} onWithdraw={item => prepareMove(item,true)} reload={sync} failed={failed} offline={offline}
        add={<button type="button" ref={addTrigger} className="sp-button" disabled={offline || busy || adding || !!target || !!match}
          onClick={event => {moveTrigger.current = event.currentTarget; setAssigned(false); setAdding(true); setError(''); setNotice('');}}>
          <span aria-hidden="true">+ </span>Gemeinsamen Artikel hinzufügen</button>} />}
    </ShoppingTrips>}
  </>;
}

function PersonalItems({ items, household, locked, onCreate, onMove }) {
  const [query, setQuery] = useState('');
  const [filter, setFilter] = useState('');
  const needle = query.trim().toLocaleLowerCase('de-DE');
  const cards = items.filter(item => (!filter || filter === (item.householdId ? 'shared' : 'private'))
    && item.name.toLocaleLowerCase('de-DE').includes(needle));
  const filters = household ? [['', 'Alle (' + items.length + ')'], ['private', 'Privat'], ['shared', 'Geteilt']] : [];
  return <>
    <ListHeader title="Persönliche Artikel" description="Persönliche Einkaufsliste" count={cards.length}
      query={query} setQuery={setQuery} filters={filters} filter={filter} setFilter={setFilter}
      add={<button type="button" className="sp-button" disabled={locked} onClick={onCreate}>
        <span aria-hidden="true">+ </span>Privaten Artikel hinzufügen</button>} />
    {!items.length ? <p>Deine persönliche Einkaufsliste ist leer.</p> :
      !cards.length ? <p>Keine passenden Artikel.</p> :
      <ul className="personal-cards" role="list">{cards.map(item =>
        <li key={item.id} className="shopping-card">
          <details open>
            <ArticleSummary name={item.name} quantity={item.quantity} unit={item.unit} />
            <div className="share-line">
              <span className="share-avatar" aria-hidden="true"><Icon name={item.householdId ? 'people' : 'user'} /></span>
              <span>{item.householdName ?? 'Privat'}</span>
            </div>
            {item.privateNote && <p className="private-note">Private Notiz: {item.privateNote}</p>}
            {household && <footer className="profile-actions">
              <button type="button" disabled={locked} onClick={() => onMove(item, Boolean(item.householdId))}>
                <Icon name={item.householdId ? 'user' : 'people'} />
                {item.householdId ? 'Zurück auf meine private Liste' : 'Auf die Gemeinschaftsliste verschieben'}
              </button>
            </footer>}
          </details>
        </li>)}</ul>}
  </>;
}
