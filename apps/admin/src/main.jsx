import { statusText } from './status.js';
import React, { useEffect, useState } from 'react';
import { createRoot } from 'react-dom/client';
import { isBackendReady } from '@smartpantry/api';
import { createLogger } from '@smartpantry/logging';
import { LoggerProvider } from '@smartpantry/logging/react';
import './style.css';

const telemetry = createLogger('admin');
if (import.meta.hot) import.meta.hot.dispose(telemetry.dispose);

function Administration() {
  const [ready, setReady] = useState(null);

  async function check() {
    setReady(null);
    setReady(await isBackendReady(telemetry.request));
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

createRoot(document.getElementById('root')).render(
  <LoggerProvider logger={telemetry.logger}><Administration /></LoggerProvider>
);
