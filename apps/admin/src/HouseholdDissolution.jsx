import React, { useState } from 'react';

export function HouseholdDissolution({ model, onDissolve, onSharedList }) {
  const [preview, setPreview] = useState(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  async function review() {
    setBusy(true);
    setError('');
    try { setPreview(await model.dissolutionPreview()); }
    catch (reason) { setError(reason.message || 'Die Folgen konnten nicht geladen werden.'); }
    finally { setBusy(false); }
  }
  async function dissolve() {
    setBusy(true);
    setError('');
    try {
      await model.dissolveHousehold(preview);
      onDissolve();
    } catch (reason) {
      setPreview(null);
      setError(reason.message || 'Auflösung nicht bestätigt. Bitte prüfe die Folgen erneut.');
    } finally { setBusy(false); }
  }
  return <section aria-label="Haushalt auflösen">
    {error && <p role="alert">{error}</p>}
    {preview ? <>
      <h3>„{preview.name}“ auflösen?</h3>
      <p>Betroffene Mitglieder: {preview.memberCount}. Eigene offene Anteile werden auf die
        jeweiligen privaten Listen übernommen ({preview.personalItemCount}).</p>
      <p>Die gemeinsame Liste mit den Einträgen für alle ({preview.commonItemCount}), das gemeinsame
        Archiv und die Einladungen werden gelöscht. Die Konten und privaten Listen bleiben bestehen.</p>
      {preview.reservationCount > 0 && <p role="status">Abgehakte Anteile in offenen Einkäufen: {preview.reservationCount}.
        Die einkaufenden Personen können ihre eigenen Haken
        korrigieren oder den Einkauf abschließen.</p>}
      <div className="profile-actions">
        {preview.reservationCount === 0 ?
          <button type="button" className="sp-button" disabled={busy} onClick={dissolve}>Auflösung bestätigen</button> :
          <button type="button" className="sp-button" onClick={onSharedList}>Einkäufe ansehen</button>}
        <button type="button" disabled={busy} onClick={() => {setError(''); setPreview(null);}}>Abbrechen</button>
      </div>
    </> : <button type="button" disabled={busy} onClick={review}>Haushalt auflösen</button>}
  </section>;
}
