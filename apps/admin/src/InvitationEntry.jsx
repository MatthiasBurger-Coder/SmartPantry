import React, { useEffect, useState } from 'react';
import { invitationAppUrl } from '@smartpantry/api';

export function InvitationEntry({ token, model, title, onClose, onJoin }) {
  const [preview, setPreview] = useState(null);
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);
  const [attempt, setAttempt] = useState(0);
  useEffect(() => {
    let active = true;
    if (token) {
      setError('');
      setPreview(null);
      model.previewInvitation(token).then(value => {
        if (active) setPreview(value);
      }).catch(reason => {
        if (active) setError(reason.message || 'Die Einladung konnte nicht geöffnet werden.');
      });
    }
    return () => { active = false; };
  }, [model, token, attempt]);
  async function join() {
    setBusy(true);
    setError('');
    try {
      await model.acceptInvitation(token);
      onJoin();
    } catch (reason) {
      setError(reason.message || 'Der Beitritt konnte nicht bestätigt werden.');
      setBusy(false);
    }
  }
  return <main className="account">
    <header className="sp-brand">SmartPantry</header>
    <section className="sp-card">
      <h1 tabIndex={-1} ref={title}>Einladung zum Haushalt</h1>
      {!token && <p role="alert">Dieser Einladungslink ist ungültig. Bitte fordere einen neuen Link an.</p>}
      {error && <p role="alert">{error}</p>}
      {token && !preview && !error && <p role="status">Einladung wird geprüft …</p>}
      {preview && <p><strong>{preview.inviterDisplayName}</strong> lädt dich in den Haushalt
        {' '}<strong>{preview.householdName}</strong> ein.</p>}
      {preview && <button type="button" className="sp-button" disabled={busy} onClick={join}>Beitreten</button>}
      {token && !preview && error && <button type="button" className="sp-button" onClick={() => setAttempt(n => n + 1)}>
        Erneut prüfen</button>}
      <button type="button" className="sp-button sp-button--secondary" disabled={busy} onClick={onClose}>
        {preview ? 'Ablehnen' : 'Zurück'}</button>
      {token && <a href={invitationAppUrl(token)}>In Android-App öffnen</a>}
    </section>
  </main>;
}
