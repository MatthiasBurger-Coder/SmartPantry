import React, { useEffect, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import { Icon } from './DashboardDemo';
import { HouseholdDissolution } from './HouseholdDissolution';

function InviteManagement({ model, inviteSlot }) {
  const [items, setItems] = useState(null);
  const [target, setTarget] = useState(null);
  const [error, setError] = useState('');
  const [notice, setNotice] = useState('');
  const [link, setLink] = useState(null);
  const [busy, setBusy] = useState(false);
  const [attempt, setAttempt] = useState(0);
  const intent = useRef(null);
  useEffect(() => {
    let active = true;
    model.getInvitations().then(value => {
      if (active) setItems(value);
    }).catch(() => { if (active) setError('Offene Einladungen konnten nicht geladen werden.'); });
    return () => { active = false; };
  }, [model, attempt]);
  function edit(item) {
    setError('');
    setNotice('');
    intent.current = null;
    setTarget(item);
  }
  async function save(event) {
    event.preventDefault();
    if (busy) return;
    const email = new FormData(event.currentTarget).get('email').trim();
    setBusy(true);
    setError('');
    try {
      intent.current ??= target.id ? model.updateInvitation(target.id, email) : model.invitationCreation(email);
      const result = await intent.current();
      const updated = result.invitation ?? result;
      if (result.linkPath) {
        setLink({id: updated.id, url: new URL(result.linkPath, window.location.origin).href});
        setNotice('Der Link ist jetzt zum Kopieren bereit.');
      } else {
        setLink(null);
        setNotice('Der Auftrag wurde bereits gespeichert. Für einen neuen Link widerrufe die Einladung und erstelle sie erneut.');
      }
      setItems(current => [...current.filter(item => item.id !== target.id && item.id !== updated.id), updated]);
      setTarget(null);
      intent.current = null;
    } catch (reason) { setError(reason.message || 'Die Einladung konnte nicht gespeichert werden.'); }
    finally { setBusy(false); }
  }
  async function revoke(id) {
    setBusy(true);
    setError('');
    try {
      await model.revokeInvitation(id);
      setItems(current => current.filter(item => item.id !== id));
      setLink(current => current?.id === id ? null : current);
      setNotice('Einladung widerrufen.');
    } catch (reason) { setError(reason.message || 'Widerruf fehlgeschlagen.'); }
    finally { setBusy(false); }
  }
  async function copy() {
    try {
      await navigator.clipboard.writeText(link.url);
      setNotice('Einladungslink kopiert.');
    } catch { setNotice('Bitte kopiere den Link aus dem Textfeld.'); }
  }
  return <section className="household-card" aria-label="Einladungen verwalten">
    <h2>Offene Einladungen</h2>
    {error && <p role="alert">{error}</p>}
    {notice && <p role="status">{notice}</p>}
    {items === null ? error ?
      <button type="button" className="sp-button" onClick={() => {setError(''); setAttempt(n => n + 1);}}>Erneut laden</button> :
      <p role="status">Einladungen werden geladen …</p> : <>
      {inviteSlot && !target && createPortal(<button type="button" onClick={() => edit({})}>
        <Icon name="plus" />Mitglied einladen</button>, inviteSlot)}
      {items.length === 0 ? !target && <div className="household-empty">
        <Icon name="people" /><strong>Keine offenen Einladungen.</strong>
        <p>Lade neue Mitglieder ein, um gemeinsam einzukaufen.</p>
        <button type="button" onClick={() => edit({})}><Icon name="plus" />Einladung anlegen</button>
      </div> : <ul className="invitation-list">{items.map(item => <li key={item.id}>
        <strong>{item.email}</strong> · Gültig bis {new Date(item.expiresAt).toLocaleString('de-DE')}
        <div className="profile-actions">
          <button type="button" disabled={busy} onClick={() => edit(item)}>Einladung bearbeiten</button>
          <button type="button" disabled={busy} onClick={() => revoke(item.id)}>Widerrufen</button>
        </div>
      </li>)}</ul>}
      {target && <form key={target.id ?? 'new'} onSubmit={save} onChange={() => {intent.current = null; setError('');}}>
          <fieldset disabled={busy}>
            <legend>{target.id ? 'Einladung bearbeiten' : 'Mitglied einladen'}</legend>
            {target.id && <p>Beim Speichern wird der bisherige Link ungültig.</p>}
            <label>E-Mail-Adresse der eingeladenen Person<input className="sp-input" type="email"
              name="email" autoComplete="off" defaultValue={target.email ?? ''} required autoFocus /></label>
            <div className="profile-actions">
              <button type="submit" className="sp-button">{target.id ? 'Änderung speichern' : 'Einladung erstellen'}</button>
              <button type="button" onClick={() => edit(null)}>Abbrechen</button>
            </div>
          </fieldset>
        </form>}
      {link && <div>
        <label>Einladungslink<input className="sp-input" readOnly value={link.url}
          autoComplete="off" onFocus={event => event.currentTarget.select()} /></label>
        <button type="button" className="sp-button sp-button--secondary" onClick={copy}>Link kopieren</button>
      </div>}
    </>}
  </section>;
}

export function HouseholdDetails({ household, model, title, onChanged, onLeft, onSharedList, onReload }) {
  const [details, setDetails] = useState(null);
  const [editing, setEditing] = useState(null);
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);
  const [notice, setNotice] = useState('');
  const [attempt, setAttempt] = useState(0);
  const [confirmation, setConfirmation] = useState(null);
  const [inviteSlot, setInviteSlot] = useState(null);
  const editButtons = useRef({});
  useEffect(() => { title.current?.focus(); }, [title]);
  useEffect(() => {
    let active = true;
    model.getHouseholdMembers().then(value => { if (active) setDetails(value); })
      .catch(() => { if (active) setError('Die Mitglieder konnten nicht geladen werden.'); });
    return () => { active = false; };
  }, [model, household.id, attempt]);
  async function saveName(event) {
    event.preventDefault();
    if (busy) return;
    const name = new FormData(event.currentTarget).get('name').trim();
    if ((!name && editing === 'common') || [...name].length > 120) {
      setError('Bitte prüfe den Haushaltsnamen (höchstens 120 Zeichen).');
      return;
    }
    setBusy(true);
    setError('');
    try {
      const updated = editing === 'common' ? await model.updateHouseholdName(name) :
        await model.updateHouseholdAlias(name || null);
      setDetails(updated);
      onChanged({...household, name: updated.personalName ?? updated.name});
      closeEditor();
      setNotice('Name gespeichert.');
    } catch (reason) { setError(reason.message || 'Der Name konnte nicht gespeichert werden.'); }
    finally { setBusy(false); }
  }
  async function confirm() {
    setBusy(true);
    setError('');
    try {
      if (confirmation === 'leave') {
        await model.leaveHousehold(details.membershipId);
        onLeft();
      } else {
        await model.removeHouseholdMember(confirmation.id);
        setDetails(current => ({...current, members: current.members.filter(member => member.id !== confirmation.id)}));
        setConfirmation(null);
        setNotice('Mitglied entfernt.');
      }
    } catch (reason) { setError(reason.message || 'Die Mitgliedschaft konnte nicht geändert werden.'); }
    finally { setBusy(false); }
  }
  const admin = household.role === 'ADMIN';
  const role = admin ? 'Admin' : 'Mitglied';
  function closeEditor() {
    setEditing(null);
    requestAnimationFrame(() => editButtons.current[editing]?.focus());
  }
  function nameRow(kind, label, value, action, editable) {
    return <div className="household-name-row">
      {editing === kind ? <form onSubmit={saveName}><fieldset disabled={busy}>
        <legend>{action}</legend>
        <label>{kind === 'common' ? 'Gemeinsamer Haushaltsname' : 'Mein Haushaltsname (optional)'}
          <input autoFocus className="sp-input" name="name" required={kind === 'common'} defaultValue={value ?? ''} />
        </label>
        <div className="profile-actions"><button type="submit" className="sp-button">Namen speichern</button>
          <button type="button" onClick={closeEditor}>Abbrechen</button></div>
      </fieldset></form> : <>
        <div><span className="household-label">{label}</span><strong>{value || 'Nicht festgelegt'}</strong></div>
        {editable && <button type="button" aria-label={action} disabled={Boolean(editing)}
          ref={node => { editButtons.current[kind] = node; }} onClick={() => { setError(''); setEditing(kind); }}>
          <Icon name="pencil" />Ändern</button>}
      </>}
    </div>;
  }
  return <>
    <header className="household-hero"><div>
      <div className="household-title"><h1 tabIndex={-1} ref={title}>{household.name}</h1>
        <span className="household-badge">Deine Rolle: {role}</span></div>
      {details && <span className="household-status">Aktiv · {details.members.length} {details.members.length === 1 ? 'Mitglied' : 'Mitglieder'}</span>}
    </div><button type="button" className="sp-button household-primary" onClick={onSharedList}>
      <Icon name="list" />Zur Gemeinschaftsliste</button></header>
    {error && <p role="alert">{error}</p>}
    {notice && <p role="status">{notice}</p>}
    {!details ? error ? <button className="sp-button" onClick={() => {setError(''); setAttempt(n => n + 1);}}>Erneut laden</button> :
      <p role="status">Mitglieder werden geladen …</p> : <>
      <div className="household-columns"><div className="household-column">
      <section className="household-card" aria-label="Haushaltsmitglieder">
        <div className="household-card-head"><h2>Mitglieder ({details.members.length})</h2><div ref={setInviteSlot} /></div>
        <ul className="household-members">{details.members.map(member => <li key={member.id}>
          <span className="household-avatar" aria-hidden="true">{Array.from(member.displayName.trim())[0]}</span>
          <div className="household-member-name"><strong>{member.displayName}</strong>
            {member.id === details.membershipId && <span className="household-label">Du</span>}</div>
          <span className="household-badge">{member.role === 'ADMIN' ? 'Admin' : 'Mitglied'}</span>
          {admin && member.role !== 'ADMIN' && <button type="button" disabled={busy}
            aria-label={member.displayName + ' entfernen'} onClick={() => setConfirmation(member)}><Icon name="trash" />Entfernen</button>}
        </li>)}</ul>
        {!admin && <button type="button" disabled={busy} onClick={() => setConfirmation('leave')}>Haushalt verlassen</button>}
        {confirmation && <section aria-label="Mitgliedschaft beenden">
          <h4>{confirmation === 'leave' ? 'Haushalt verlassen?' : confirmation.displayName + ' entfernen?'}</h4>
          <p>Eigene offene Anteile werden einmal privat kopiert und bleiben zusätzlich beim Admin.
            Abgehakte Mengen bleiben im jeweiligen Korb. Den Einkauf des ausscheidenden Mitglieds kann der Admin anschließend prüfen.</p>
          <div className="profile-actions">
            <button type="button" className="sp-button" disabled={busy} onClick={confirm}>
              {confirmation === 'leave' ? 'Austritt bestätigen' : 'Entfernen bestätigen'}</button>
            <button type="button" disabled={busy} onClick={() => setConfirmation(null)}>Abbrechen</button>
          </div>
        </section>}
      </section>
      {admin && <InviteManagement model={model} inviteSlot={inviteSlot} />}
      </div><div className="household-column">
        <section className="household-card" aria-label="Haushaltsnamen"><h2>Haushaltsnamen</h2>
          {nameRow('common', 'Gemeinsamer Name', details.name, 'Gemeinsamen Namen ändern', admin)}
          {nameRow('personal', 'Mein Name für diesen Haushalt', details.personalName, 'Persönlichen Namen ändern', true)}
        </section>
        {admin && <HouseholdDissolution model={model} onDissolve={onLeft} />}
      </div></div>
    </>}
    <button className="household-reload" type="button" onClick={onReload}>Neu laden</button>
  </>;
}
