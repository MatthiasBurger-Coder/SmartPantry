import { statusText } from './status.js';
import React, { useEffect, useState } from 'react';
import { createRoot } from 'react-dom/client';
import { isBackendReady, correlatedFetch } from '@smartpantry/api';
import './style.css';

function Administration() {
  const [ready, setReady] = useState(null);

  async function check() {
    setReady(null);
    setReady(await isBackendReady(correlatedFetch(fetch, () => crypto.randomUUID())));
  }

  useEffect(() => { check(); }, []);

  return (
    <main>
      <header className="sp-brand">SmartPantry <span>Administration</span></header>
      <section className="sp-card">
        <h1>Serverstatus</h1>
        <p role="status" className={`sp-badge ${ready === null ? '' :
          ready ? 'sp-badge--success' : 'sp-badge--error'}`}>
          {statusText(ready)}
        </p>
        <button className="sp-button" disabled={ready === null} onClick={check}>Erneut prüfen</button>
      </section>
    </main>
  );
}

createRoot(document.getElementById('root')).render(<Administration />);
