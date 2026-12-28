import { useLogger } from './LoggerProvider';
import { statusText } from './status.js';
import React, { useEffect, useLayoutEffect, useRef, useState } from 'react';
import { isBackendReady, businessFetch } from '@smartpantry/api';
import './style.css';

export function Administration() {
  const logger = useLogger();
  const [ready, setReady] = useState(null);
  const retry = useRef(null);
  const restoreFocus = useRef(false);

  async function check() {
    restoreFocus.current = document.activeElement === retry.current;
    setReady(null);
    setReady(await isBackendReady(businessFetch(fetch, () => crypto.randomUUID(), (code, id) => logger?.log('ERROR', code, id))));
  }

  useEffect(() => { check(); }, []);
  useLayoutEffect(() => {
    if (ready === null || !restoreFocus.current) return;
    // Beim Sperren verliert die Schaltfläche den Fokus. Ein neues Ziel hat Vorrang.
    if (document.activeElement === document.body) retry.current.focus();
    restoreFocus.current = false;
  }, [ready]);

  return (
    <main>
      <header className="sp-brand">SmartPantry <span>Administration</span></header>
      <section className="sp-card">
        <h1>Serverstatus</h1>
        <p role="status" className={`sp-badge ${ready === null ? '' :
          ready ? 'sp-badge--success' : 'sp-badge--error'}`}>
          {statusText(ready)}
        </p>
        <div className="profile-actions">
          <button ref={retry} className="sp-button" disabled={ready === null} onClick={check}>Erneut prüfen</button>
          <button type="button" className="sp-button" onClick={() => window.location.assign('/')}>Zurück zur Anmeldung</button>
        </div>
      </section>
    </main>
  );
}
