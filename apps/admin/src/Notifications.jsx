import React, { useEffect, useRef, useState } from 'react';
import { purchaseNotice } from '@smartpantry/api';

export function Notifications({ model, title, onSharedList }) {
  const [items, setItems] = useState(null);
  const [error, setError] = useState('');
  const [attempt, setAttempt] = useState(0);
  const view = useRef(0);
  useEffect(() => {
    let active = true;
    setItems(null);
    setError('');
    model.getNotifications().then(value => {if (active) setItems(value);})
      .catch(() => {if (active) setError('Die Hinweise konnten nicht geladen werden.');});
    return () => {active = false; view.current++;};
  }, [model, attempt]);
  async function open(id) {
    const requestView = view.current;
    try {
      const current = await model.getHousehold();
      if (requestView !== view.current) return;
      if (current?.id === id && current.role === 'ADMIN') return onSharedList();
      setItems(rows => (rows ?? []).map(row => row.householdId === id ? {...row, householdId:null} : row));
    } catch { if (requestView === view.current) setError('Das Haushaltsziel konnte nicht geprüft werden.'); }
  }
  return <section className="account profile community-panel"><div className="sp-card">
    <h1 tabIndex={-1} ref={title}>Benachrichtigungen</h1>
    {error && <p role="alert">{error}</p>}
    {items === null ? !error && <p role="status">Hinweise werden geladen …</p> :
      items.length === 0 ? <p>Du hast keine Hinweise.</p> : <ul>{items.map(item => purchaseNotice(item.kind) ? <li key={item.id}>
        <strong>Entscheidung zu deinem Einkauf</strong><p>{purchaseNotice(item.kind)}</p>
        <time dateTime={item.createdAt}>{new Date(item.createdAt).toLocaleString('de-DE')}</time></li> : item.kind === 'SHOPPING_CONFLICT' ?
        <li key={item.id}><strong>🔵 Änderung überschrieben</strong>
          {item.discardedValue && <p>Dein verworfener Wert: {item.discardedValue}</p>}
          <time dateTime={item.createdAt}>{new Date(item.createdAt).toLocaleString('de-DE')}</time></li> : <li key={item.id}>
        <strong>Offene Mengen prüfen</strong>
        <p>Ein Mitglied hat den Haushalt verlassen. Die gemeinsamen Mengen bleiben erhalten.</p>
        <time dateTime={item.createdAt}>{new Date(item.createdAt).toLocaleString('de-DE')}</time>
        {item.householdId ? <button type="button" className="sp-button sp-button--secondary"
          onClick={() => open(item.householdId)}>Gemeinschaftsliste ansehen</button> : <p>Das Ziel ist nicht mehr verfügbar.</p>}
      </li>)}</ul>}
    <button type="button" className="sp-button sp-button--secondary" onClick={() => setAttempt(n => n + 1)}>Hinweise aktualisieren</button>
  </div></section>;
}
