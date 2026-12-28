import React, { useState } from 'react';
import { purchaseDecision } from '@smartpantry/api';
import { PurchaseReview } from './PurchaseReview.jsx';
import { Icon } from './DashboardDemo';

export function HouseholdDissolution({ model, onDissolve }) {
  const [preview, setPreview] = useState(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const [departed, setDeparted] = useState(null);
  const [values, setValues] = useState({});
  const [notice, setNotice] = useState('');
  const marked = (preview?.trips ?? []).filter(trip => trip.items.length);
  const decisions = marked.map(trip => purchaseDecision(trip,values));
  async function review() {
    setBusy(true);
    setError('');
    try { setValues({}); setNotice(''); setDeparted(null); setPreview(await model.dissolutionPreview()); }
    catch (reason) { setError(reason.message || 'Die Folgen konnten nicht geladen werden.'); }
    finally { setBusy(false); }
  }
  async function dissolve() {
    setBusy(true);
    setError('');
    try {
      if (decisions.length) await model.dissolveHousehold(preview,decisions);
      else await model.dissolveHousehold(preview);
      onDissolve();
    } catch (reason) {
      setPreview(null);
      setError(reason.message || 'Auflösung nicht bestätigt. Bitte prüfe die Folgen erneut.');
    } finally { setBusy(false); }
  }
  async function departedReviews() {
    setBusy(true); setError(''); setNotice('');
    try { setValues({}); setDeparted(await model.getPurchaseReviews()); }
    catch (reason) { setError(reason.message || 'Die Einkäufe konnten nicht geladen werden.'); }
    finally { setBusy(false); }
  }
  async function resolve(trip) {
    setBusy(true); setError('');
    try {
      await model.resolvePurchase(purchaseDecision(trip,values));
      setDeparted(rows => rows.filter(row => row.id !== trip.id)); setNotice('Einkauf geprüft.');
    } catch (reason) { setError(reason.message || 'Bitte lade die Einkäufe erneut.'); }
    finally { setBusy(false); }
  }
  const form = trip => <PurchaseReview key={trip.id} trip={trip} values={values} setValues={setValues} disabled={busy} />;
  return <>
    {error && <p role="alert">{error}</p>}
    {notice && <p role="status">{notice}</p>}
    {!preview && <section className="household-card" aria-label="Verwaltung">
      <h2>Verwaltung</h2>
      <button type="button" disabled={busy} onClick={departedReviews}><Icon name="list" />Einkäufe ausgeschiedener Mitglieder prüfen</button>
      {departed && <section aria-label="Einkäufe ausgeschiedener Mitglieder">
        {!departed.length ? <p>Keine ausstehenden Einkäufe.</p> : <p>Gib die tatsächlich gekaufte Menge an. Die übrigen Mengen bleiben offen.</p>}
        {departed.map(trip => <div key={trip.id}>{form(trip)}
          <button type="button" disabled={busy || !purchaseDecision(trip,values)} onClick={() => resolve(trip)}>Einkauf bestätigen</button>
        </div>)}
        <button type="button" disabled={busy} onClick={() => setDeparted(null)}>Schließen</button>
      </section>}
    </section>}
    <section className="household-card household-danger" aria-label="Haushalt auflösen">
      <h2><Icon name="warning" />Gefahrenzone</h2>
    {preview ? <>
      <h3>„{preview.name}“ auflösen?</h3>
      <p>Betroffene Mitglieder: {preview.memberCount}. Eigene offene Anteile werden auf die
        jeweiligen privaten Listen übernommen ({preview.personalItemCount}).</p>
      <p>Die gemeinsame Liste mit den Einträgen für alle ({preview.commonItemCount}), das gemeinsame
        Archiv und die Einladungen werden gelöscht. Die Konten und privaten Listen bleiben bestehen.</p>
      {preview.reservationCount > 0 && <p>Gekaufte Mengen sind erledigt. Freigegebene persönliche Mengen gehen an die privaten Listen.
        Die Entscheidungen werden mit „Auflösung bestätigen“ wirksam.</p>}
      {(preview.trips ?? []).map(form)}
      <div className="profile-actions">
        <button type="button" className="sp-button" disabled={busy || decisions.includes(null) || (preview.reservationCount > 0 && !marked.length)} onClick={dissolve}>Auflösung bestätigen</button>
        <button type="button" disabled={busy} onClick={() => {setError(''); setPreview(null);}}>Abbrechen</button>
      </div>
    </> : <>
      <p>Die gemeinsame Liste, das Haushaltsarchiv und offene Einladungen werden dauerhaft gelöscht.</p>
      <button type="button" disabled={busy} onClick={review}>Haushalt auflösen</button>
    </>}
  </section></>;
}
