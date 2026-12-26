import React, { useEffect, useState } from 'react';
import { createRoot } from 'react-dom/client';
import { isBackendReady } from '@smartpantry/api';
import './style.css';

function Administration() {
  const [ready, setReady] = useState(null);

  async function check() {
    setReady(null);
    setReady(await isBackendReady());
  }

  useEffect(() => { check(); }, []);

  return (
    <main>
      <strong>SmartPantry / Administration</strong>
      <h1>Serverstatus</h1>
      <p role="status">{ready === null ? 'Prüfe Verbindung …' :
        ready ? 'Server bereit' : 'Server nicht verfügbar'}</p>
      <button disabled={ready === null} onClick={check}>Erneut prüfen</button>
    </main>
  );
}

createRoot(document.getElementById('root')).render(<Administration />);
