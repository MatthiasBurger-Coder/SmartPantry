import React, { useEffect, useRef, useState } from 'react';
import { HouseholdDissolution } from './HouseholdDissolution';

function InviteManagement({ model }) {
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
  return <section aria-label="Einladungen verwalten">
    <h3>Einladungen</h3>
    {error && <p role="alert">{error}</p>}
    {notice && <p role="status">{notice}</p>}
    {items === null ? error ?
      <button type="button" className="sp-button" onClick={() => {setError(''); setAttempt(n => n + 1);}}>Erneut laden</button> :
      <p role="status">Einladungen werden geladen …</p> : <>
      {items.length === 0 ? <p>Keine offenen Einladungen.</p> : <ul>{items.map(item => <li key={item.id}>
        <strong>{item.email}</strong> · Gültig bis {new Date(item.expiresAt).toLocaleString('de-DE')}
        <div className="profile-actions">
          <button type="button" disabled={busy} onClick={() => edit(item)}>Einladung bearbeiten</button>
          <button type="button" disabled={busy} onClick={() => revoke(item.id)}>Widerrufen</button>
        </div>
      </li>)}</ul>}
      {target === null ? <button type="button" className="sp-button" onClick={() => edit({})}>Mitglied einladen</button> :
        <form key={target.id ?? 'new'} onSubmit={save} onChange={() => {intent.current = null; setError('');}}>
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

export function HouseholdDetails({ household, model, onChanged, onLeft, onSharedList }) {
  const [details, setDetails] = useState(null);
  const [editing, setEditing] = useState(null);
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);
  const [notice, setNotice] = useState('');
  const [attempt, setAttempt] = useState(0);
  const [confirmation, setConfirmation] = useState(null);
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
      setEditing(null);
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
  const admin = details?.role === 'ADMIN';
  return <>
    {error && <p role="alert">{error}</p>}
    {notice && <p role="status">{notice}</p>}
    {!details ? error ? <button className="sp-button" onClick={() => {setError(''); setAttempt(n => n + 1);}}>Erneut laden</button> :
      <p role="status">Mitglieder werden geladen …</p> : <>
      <section aria-label="Haushaltsnamen">
        <h3>Haushaltsnamen</h3>
        <p>Gemeinsamer Name: {details.name}</p>
        {details.personalName && <p>Mein Name für diesen Haushalt: {details.personalName}</p>}
        {editing ? <form onSubmit={saveName}><fieldset disabled={busy}>
          <legend>{editing === 'common' ? 'Gemeinsamen Namen ändern' : 'Persönlichen Namen ändern'}</legend>
          <label>{editing === 'common' ? 'Gemeinsamer Haushaltsname' : 'Mein Haushaltsname (optional)'}
            <input autoFocus className="sp-input" name="name" required={editing === 'common'}
              defaultValue={editing === 'common' ? details.name : details.personalName ?? ''} />
          </label>
          <div className="profile-actions"><button type="submit" className="sp-button">Namen speichern</button>
            <button type="button" onClick={() => setEditing(null)}>Abbrechen</button></div>
        </fieldset></form> : <div className="profile-actions">
          {admin && <button type="button" onClick={() => setEditing('common')}>Gemeinsamen Namen ändern</button>}
          <button type="button" onClick={() => setEditing('personal')}>Persönlichen Namen ändern</button>
        </div>}
      </section>
      <section aria-label="Haushaltsmitglieder">
        <h3>Mitglieder</h3>
        <ul>{details.members.map(member => <li key={member.id}>
          <strong>{member.displayName}</strong> · {member.role === 'ADMIN' ? 'Admin' : 'Mitglied'}
          {admin && member.role !== 'ADMIN' && <button type="button" disabled={busy}
            onClick={() => setConfirmation(member)}>{member.displayName} entfernen</button>}
        </li>)}</ul>
        {!admin && <button type="button" disabled={busy} onClick={() => setConfirmation('leave')}>Haushalt verlassen</button>}
        {confirmation && <section aria-label="Mitgliedschaft beenden">
          <h4>{confirmation === 'leave' ? 'Haushalt verlassen?' : confirmation.displayName + ' entfernen?'}</h4>
          <p>{confirmation === 'leave' ? 'Deine gemeinsamen Mengen bleiben im Haushalt und gehen zur Prüfung an den Admin.' :
            'Eigene offene Anteile werden für das Mitglied privat kopiert. Die Mengen bleiben zusätzlich im Haushalt.'}</p>
          <div className="profile-actions">
            <button type="button" className="sp-button" disabled={busy} onClick={confirm}>
              {confirmation === 'leave' ? 'Austritt bestätigen' : 'Entfernen bestätigen'}</button>
            <button type="button" disabled={busy} onClick={() => setConfirmation(null)}>Abbrechen</button>
          </div>
        </section>}
      </section>
      {admin && <InviteManagement model={model} />}
      {admin && <HouseholdDissolution model={model} onDissolve={onLeft} onSharedList={onSharedList} />}
    </>}
  </>;
}
