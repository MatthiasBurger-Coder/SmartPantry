import React from 'react';
import { createRoot } from 'react-dom/client';
import '../src/style.css';
import { DashboardDemo, DemoNavigation, DemoSettings, DemoTools, DemoContent } from '../src/DashboardDemo';

// Platz für die Seitenleiste und die Begrüßung aus #68 im Referenzformat.
createRoot(document.getElementById('root')).render(
  <form style={{ display: 'grid', gridTemplateColumns: '263px 1fr', fontSize: 17 }}>
    <DashboardDemo>
      <aside style={{ display: 'grid', alignContent: 'space-between', background: 'var(--sp-surface)', padding: '105px 20px 40px' }}>
        <DemoNavigation />
        <DemoSettings />
      </aside>
      <main style={{ maxWidth: 'none', margin: 0, padding: '27px 34px' }}>
        <header style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', height: 90 }}>
          <div><h1>Guten Morgen, Alex!</h1>Das ist deine Übersicht für heute.</div>
          <DemoTools />
        </header>
        <DemoContent />
      </main>
    </DashboardDemo>
  </form>
);
