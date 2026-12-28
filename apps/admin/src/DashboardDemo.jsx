import React, { createContext, useContext, useEffect, useRef, useState } from 'react';
import './dashboard-demo.css';

const cards = [
  { title: 'Einkaufsliste', icon: 'list', value: '14 Produkte', detail: '+3 neu heute', status: '7 erledigt · 14 offen' },
  { title: 'Kassenbons', icon: 'receipt', value: '12 Belege', detail: 'Zuletzt gestern hochgeladen', status: '142,30 € diesen Monat' },
  { title: 'Gemeinschaften', icon: 'people', value: '1 Aktiv', detail: 'Familie Alex (3 Mitglieder)', status: 'Zuletzt aktiv vor 2 Std.' },
  { title: 'Einstellungen', icon: 'settings', value: 'System bereit', detail: 'Benachrichtigungen aktiv', status: 'Profil & App konfiguriert' }
];

const products = ['Milch (1 Liter) - Hinzugefügt heute', 'Brot (500 g) - Hinzugefügt heute', 'Äpfel (1 kg)', 'Eier (10er Pack)'];
const receipts = [
  ['REWE', 'Gestern, 17:24 Uhr', '24,15 €', 12],
  ['ALDI Süd', '21. Okt, 11:15 Uhr', '18,30 €', 7],
  ['EDEKA', '18. Okt, 14:02 Uhr', '32,85 €', 15],
  ['Lidl', '14. Okt, 09:40 Uhr', '12,10 €', 4]
];

const paths = {
  home: 'M3 10 12 2l9 8v11H3Z M9 21V12h6v9',
  cart: 'M1 3h3l3 13h12l3-10H5 M10 20a1.5 1.5 0 1 1-3 0 1.5 1.5 0 1 1 3 0 M20 20a1.5 1.5 0 1 1-3 0 1.5 1.5 0 1 1 3 0',
  list: 'M8 4H5Q3 4 3 6v14q0 2 2 2h14q2 0 2-2V6q0-2-2-2h-3 M8 2h8v4H8Z M8 13l3 3 5-6',
  receipt: 'M4 2l4 2 4-2 4 2 4-2v20l-4-2-4 2-4-2-4 2Z M8 9h8 M8 13h6',
  people: 'M15 7a4 4 0 1 1-8 0 4 4 0 1 1 8 0 M2 21q0-7 9-7t8 7 M18 3q6 4 0 8 M20 15q3 1 3 6',
  settings: 'M10 2h4l1 3 3 1 2-1 2 4-2 2v3l2 2-2 3-3-1-2 1-1 3h-4l-1-3-3-1-2 1-2-3 2-2v-3L2 9l2-4 3 1 2-1Z M16 12a4 4 0 1 1-8 0 4 4 0 1 1 8 0',
  upload: 'M12 16V2m-6 6 6-6 6 6 M2 15v4q0 2 2 2h16q2 0 2-2v-4',
  plus: 'M4 12h16 M12 4v16',
  pencil: 'm4 16 11-11 4 4L8 20l-5 1z M13 7l4 4',
  trash: 'M3 6h18 M9 6V3h6v3 M6 6l1 15h10l1-15 M10 10v7 M14 10v7',
  warning: 'm12 3 10 18H2z M12 9v5 M12 17v.2',
  user: 'M16 7a4 4 0 1 1-8 0 4 4 0 1 1 8 0 M3 21c0-8 18-8 18 0',
  arrow: 'M4 12h16m-7-7 7 7-7 7',
  search: 'M17 10a7 7 0 1 1-14 0 7 7 0 1 1 14 0 M15 15l6 6',
  bell: 'M4 17q2-3 2-8a6 6 0 0 1 12 0q0 5 2 8Z M10 20q2 3 4 0'
};

export function Icon({ name }) {
  return <svg aria-hidden="true" width="22" height="22" viewBox="0 0 24 24" fill="none"
    stroke="currentColor" strokeWidth="1.7" strokeLinecap="round" strokeLinejoin="round">
    <path d={paths[name]} />
  </svg>;
}

const Demo = createContext(null);

// Im Kontorahmen je Sitzung neu einhängen. Die Demo benötigt keine Kontodaten.
export function DashboardDemo({ children, page, onHousehold, onList, onNotifications }) {
  const [notice, setNotice] = useState(null);
  const closeButton = useRef(null);
  useEffect(() => { setNotice(null); }, [page]);

  function dismiss() {
    setNotice(null);
    notice.trigger.focus();
  }

  useEffect(() => {
    if (!notice) return;
    closeButton.current.focus();
    function onKey(event) {
      if (event.key === 'Escape') dismiss();
    }
    document.addEventListener('keydown', onKey);
    return () => document.removeEventListener('keydown', onKey);
  }, [notice]);

  function show(title) {
    if (onNotifications && title === 'Benachrichtigungen') return onNotifications;
    if (onHousehold && title === 'Gemeinschaften') return onHousehold;
    if (onList && title === 'Einkaufsliste') return () => onList(false);
    if (onList && title === 'Artikel hinzufügen') return () => onList(true);
    return event => setNotice({ title, trigger: event.currentTarget });
  }

  return <Demo.Provider value={{ show, overview: () => setNotice(null) }}>
    {children}
    {notice && <div role="dialog" aria-label={notice.title} aria-describedby="demo-description" className="demo-notice">
      <strong>{notice.title}</strong>
      <span id="demo-description">Diese Funktion ist in der Demo noch nicht verfügbar.</span>
      <button type="button" className="sp-button" ref={closeButton} onClick={dismiss}>Schließen</button>
    </div>}
  </Demo.Provider>;
}

export function DemoNavigation({ onOverview, disabled, panel }) {
  const { show, overview } = useContext(Demo);
  return <nav className="demo-nav" aria-label="Hauptnavigation">
    <button type="button" aria-current={onOverview ? undefined : 'page'} disabled={disabled}
      onClick={onOverview ?? overview}><Icon name="home" />Übersicht</button>
    {cards.slice(0, 3).map(({ title, icon }) =>
      <button key={title} type="button" disabled={disabled}
        aria-current={(panel?.startsWith('list') && icon === 'list') || (panel === 'household' && icon === 'people') ? 'page' : undefined}
        onClick={show(title)}><Icon name={icon === 'list' ? 'cart' : icon} />{title}</button>)}
  </nav>;
}

export function DemoSettings() {
  const { show } = useContext(Demo);
  return <button type="button" className="demo-settings" onClick={show('Einstellungen')}><Icon name="settings" />Einstellungen</button>;
}

export function DemoTools() {
  const { show } = useContext(Demo);
  return <div className="demo-tools">
    <label><Icon name="search" />
      <input type="search" aria-label="Suche in Einkaufsliste & Kassenbons" autoComplete="off"
        placeholder="Suche in Einkaufsliste & Kassenbons…" onKeyDown={event => {
          if (event.key === 'Enter' && !event.nativeEvent.isComposing) {
            event.preventDefault();
            show('Suche')(event);
          }
        }} />
    </label>
    <button type="button" aria-label="Benachrichtigungen" onClick={show('Benachrichtigungen')}><Icon name="bell" /></button>
    <span>Premium</span>
  </div>;
}

export function DemoContent() {
  const { show } = useContext(Demo);
  return <div className="demo-content">
    <div className="demo-actions">
      <button type="button" onClick={show('Bon hochladen')}><Icon name="upload" />Bon hochladen</button>
      <button type="button" onClick={show('Artikel hinzufügen')}><Icon name="plus" />Artikel hinzufügen</button>
    </div>
    <div className="demo-cards">
      {cards.map(({ title, value, icon, detail, status }) =>
        <button type="button" key={title} onClick={show(title)}>
          <span>{title}{icon === 'settings' && ' (Config)'}<Icon name={icon} /></span>
          <strong>{value}</strong>
          <span>{detail}</span>
          <small>{status}</small>
        </button>)}
    </div>
    <div className="demo-previews">
      <section>
        <h2>Einkaufsliste (Vorschau)</h2>
        {products.map(product => <label key={product}>
          <input type="checkbox" autoComplete="off" />{product}
        </label>)}
        <button type="button" onClick={show('Einkaufsliste')}><Icon name="plus" />10 weitere Artikel auf der Liste</button>
        <button type="button" className="demo-link" onClick={show('Einkaufsliste')}>Zur Einkaufsliste<Icon name="arrow" /></button>
      </section>
      <section>
        <h2>Kassenbons (Letzte Belege)</h2>
        {receipts.map(([store, date, total, count]) =>
          <button type="button" className="demo-receipt" key={store} onClick={show(store)}>
            <span>{store}<small>{date}</small></span>
            <span>{total}<small>({count} Artikel)</small></span>
          </button>)}
        <button type="button" className="demo-link" onClick={show('Kassenbons')}>Alle Kassenbons<Icon name="arrow" /></button>
      </section>
    </div>
  </div>;
}
