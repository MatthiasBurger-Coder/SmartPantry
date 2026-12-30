import React, { useEffect, useRef, useState, useSyncExternalStore } from 'react';
import { createAccount, invitationAppUrl, invitationTokenFromPath } from '@smartpantry/api';
import { InvitationEntry } from './InvitationEntry';
import { Notifications } from './Notifications';
import { Profile } from './Profile';
import { CommunityPanel } from './CommunityPanel';
import { DashboardDemo, DemoNavigation, DemoSettings, DemoTools, DemoContent, Icon } from './DashboardDemo';
import './style.css';
import './household.css';

const storage = {
  get: async key => localStorage.getItem(key),
  set: async (key, value) => localStorage.setItem(key, value),
  remove: async key => localStorage.removeItem(key)
};
const titles = { login: 'Anmelden', register: 'Konto erstellen', verify: 'E-Mail bestätigen',
  profile: 'Mein Profil', pending: 'Abmeldung ausstehend', checking: 'Sitzung wird geprüft …' };

function Dashboard({ state, model, title, view, setPanel, selectList }) {
  const { name, message, busy } = state;
  const panel = view?.panel;
  const profile = state.screen === 'profile';
  function navigate(next) {
    if (profile) model.act('cancelProfile');
    setPanel(next);
  }
  useEffect(() => { title.current?.focus(); }, [panel, title]);
  const initials = name.trim().split(/\s+/).slice(0, 2).map(part => Array.from(part)[0]).join('');
  return <DashboardDemo model={model} onProfile={() => { setPanel(null); model.act('profile'); }} page={panel ?? state.screen}
    onHousehold={() => navigate('household')} onList={add => navigate(add ? 'list-add' : 'list')}
    onNotifications={() => navigate('notifications')}>
    <main className="dashboard">
      {!profile && !panel && <header className="dashboard-greeting">
        <h1 tabIndex={-1} ref={title}>Guten Morgen, {name}!</h1>
        {message && <div role="alert">{message}</div>}
      </header>}
      <aside className="dashboard-sidebar">
        <div className="sp-brand">SmartPantry</div>
        <DemoNavigation onOverview={profile || panel ? () => navigate(null) : undefined} panel={panel}
          disabled={profile && busy} />
        <section aria-label="Benutzerkonto">
          <div className="dashboard-identity">
            <span aria-hidden="true">{initials}</span>
            <div><strong>{name}</strong><small>Benutzerkonto</small></div>
          </div>
          <button type="button" aria-current={profile ? 'page' : undefined} disabled={busy && !profile}
            onClick={() => { setPanel(null); if (profile) title.current.focus(); else model.act('profile'); }}><Icon name="user" />Mein Profil</button>
          <DemoSettings />
          <button type="button" disabled={busy && !profile} onClick={() => model.act('logout')}>
            <svg aria-hidden="true" width="21" height="21" viewBox="0 0 24 24" fill="none"
              stroke="currentColor" strokeWidth="1.7" strokeLinecap="round" strokeLinejoin="round">
              <path d="M10 3H4v18h6 M9 12h12m-5-5 5 5-5 5" />
            </svg>Abmelden
          </button>
        </section>
      </aside>
      {profile ? <div className="account profile">
        <form className="sp-card" noValidate onSubmit={event => {
          event.preventDefault();
          if (state.profile && !state.reloadProfile && !busy) model.act('saveProfile');
        }}>
          <h1 tabIndex={-1} ref={title}>{titles.profile}</h1>
          {message && !state.profileError && <div role="alert">{message}</div>}
          <Profile state={state} model={model} />
        </form>
      </div> : panel === 'notifications' ? <Notifications model={model} title={title} onSharedList={() => navigate('list-shared')} /> :
        panel ? <CommunityPanel key={panel === 'list-add' ? 'list' : panel} page={panel} model={model} title={title} view={view} selectList={selectList}
        onSharedList={() => navigate('list-shared')} /> :
        <><DemoTools /><DemoContent /></>}
    </main>
  </DashboardDemo>;
}

export function Account() {
  const [model] = useState(() => createAccount({ request: fetch, uuid: () => crypto.randomUUID(), storage }));
  const s = useSyncExternalStore(model.subscribe, model.snapshot);
  const title = useRef(null);
  const readInvitation = () => window.location.pathname === '/invite'
    ? { token: invitationTokenFromPath(window.location.pathname + window.location.hash) } : null;
  const [invitation, setInvitation] = useState(readInvitation);
  // Nur die Auswahl überlebt checking. Inhalte gehören der kurzlebigen Ansicht.
  const [view, setView] = useState(null);
  function setPanel(panel) {
    setView(panel ? { owner: model.activeAccountId(), panel, shared: panel === 'list-shared' } : null);
  }
  function selectList(shared, home) {
    setView(current => {
      if (current !== view) return current;
      const panel = current.panel === 'list-add' ? 'list' : current.panel;
      if (panel === current.panel && current.shared === shared && current.home === home) return current;
      return { ...current, panel, shared, home };
    });
  }
  function closeInvitation(joined = false) {
    setInvitation(null);
    setPanel(joined ? 'household' : null);
    if (window.location.pathname === '/invite') window.history.replaceState(null, '', '/');
  }
  useEffect(() => {
    function scrub() {
      if (window.location.pathname === '/invite' && window.location.hash) {
        window.history.replaceState(null, '', '/invite');
      }
    }
    function readNavigation() {
      if (window.location.pathname === '/invite' && !window.location.hash) return;
      setInvitation(readInvitation());
      scrub();
    }
    scrub();
    window.addEventListener('popstate', readNavigation);
    window.addEventListener('hashchange', readNavigation);
    return () => {
      window.removeEventListener('popstate', readNavigation);
      window.removeEventListener('hashchange', readNavigation);
    };
  }, []);
  const [now, time] = useState(Date.now);
  useEffect(() => {
    const start = () => model.act('start');
    const resume = () => { if (model.snapshot().screen === 'pending') model.act('logout'); };
    const restore = event => { if (event.persisted) window.location.reload(); };
    const hide = () => model.act('invalidate');
    const visibility = () => model.act(document.hidden ? 'background' : 'foreground');
    const invalidate = event => {
      if (['sp-logout', 'sp-login'].includes(event.key) && event.newValue) hide();
    };
    visibility();
    start();
    document.addEventListener('visibilitychange', visibility);
    window.addEventListener('online', resume);
    window.addEventListener('pageshow', restore);
    window.addEventListener('pagehide', hide);
    window.addEventListener('storage', invalidate);
    return () => {
      document.removeEventListener('visibilitychange', visibility);
      model.dispose();
      window.removeEventListener('online', resume);
      window.removeEventListener('pageshow', restore);
      window.removeEventListener('pagehide', hide);
      window.removeEventListener('storage', invalidate);
    };
  }, [model]);
  useEffect(() => { title.current?.focus(); }, [s.screen, invitation]);
  useEffect(() => {
    if (view && s.screen !== 'checking' && !model.isCurrentAccount(view.owner)) setView(null);
  }, [s.screen, view, model]);
  useEffect(() => {
    if (now >= Math.max(s.retryAt, s.resendAt) && s.screen !== 'pending') return;
    const timer = setTimeout(() => {
      time(Date.now());
      if (s.screen === 'pending') model.act('logout');
    }, s.screen === 'pending' ? 10000 : 1000);
    return () => clearTimeout(timer);
  }, [now, s.retryAt, s.resendAt, s.screen, model]);

  const field = (key, label, type = 'text', options = {}) =>
    <label>{label}<input className="sp-input" type={type} value={s[key]} disabled={s.busy}
      onChange={event => model.edit(key, event.target.value)} {...options} /></label>;
  const button = (label, action, until = 0, primary = false) => {
    const left = Math.ceil((until - now) / 1000);
    const submit = action === 'submit';
    return <button type={submit ? 'submit' : 'button'} disabled={s.busy || left > 0}
      className={primary ? 'sp-button' : 'sp-button sp-button--secondary'}
      onClick={submit ? undefined : () => model.act(action)}>
      {label}{left > 0 && ' (' + left + ' s)'}
    </button>;
  };
  const register = s.screen === 'register';
  const verify = s.screen === 'verify';
  const login = s.screen === 'login';
  if (s.screen === 'account' || s.screen === 'profile') {
    if (invitation && s.screen === 'account') return <InvitationEntry key={invitation.token}
      token={invitation.token} model={model} title={title}
      onClose={() => closeInvitation()} onJoin={() => closeInvitation(true)} />;
    return <Dashboard state={s} model={model} title={title} view={view && model.isCurrentAccount(view.owner) ? view : null}
      setPanel={setPanel} selectList={selectList} />;
  }
  return <main className="account">
    <header className="sp-brand">SmartPantry</header>
    <form className="sp-card" noValidate onSubmit={async event => {
      event.preventDefault();
      await model.act('submit');
      if (login && model.snapshot().screen === 'account') {
        // Der Sitzungscookie hat sich auch für andere Tabs geändert.
        localStorage.setItem('sp-login', '1');
        localStorage.removeItem('sp-login');
      }
    }}>
      <h1 tabIndex={-1} ref={title}>{titles[s.screen]}</h1>
      {invitation && (login || register || verify) && <section aria-label="Einladung zum Haushalt">
        <p>{invitation.token ? 'Nach der Anmeldung kannst du deine Einladung prüfen.' :
          'Dieser Einladungslink ist ungültig. Bitte fordere einen neuen Link an.'}</p>
        {invitation.token && <a href={invitationAppUrl(invitation.token)}>In Android-App öffnen</a>}
        <button type="button" className="sp-button sp-button--secondary" onClick={() => closeInvitation()}>
          Einladung verwerfen</button>
      </section>}
      {s.message && !s.profileError && <div role="alert">{s.message}</div>}
      {register && field('displayName', 'Anzeigename', 'text', { autoComplete: 'nickname' })}
      {(login || register || verify) && field('email', 'E-Mail-Adresse', 'email', { autoComplete: 'username' })}
      {(login || register) && field('password', 'Passwort', 'password',
        { autoComplete: register ? 'new-password' : 'current-password' })}
      {register && <small>15 bis 256 Zeichen</small>}
      {register && (s.terms ? <section>
        <h2>Bedingungen · {s.terms.version}</h2><p>{s.terms.text}</p>
        <label><input type="checkbox" checked={s.consent} disabled={s.busy}
          onChange={event => model.edit('consent', event.target.checked)} /> Ich stimme den Bedingungen zu.</label>
      </section> : button('Bedingungen laden', 'register'))}
      {verify && <>Der Code gilt 15 Minuten. Nach 60 Sekunden kannst du einen neuen anfordern.
        {field('code', 'Bestätigungscode', 'text', { inputMode: 'numeric', autoComplete: 'one-time-code' })}</>}
      {(login || verify || (register && s.terms)) && button(titles[s.screen], 'submit', s.retryAt, true)}
      {verify && button('Neuen Code anfordern', 'resend', s.resendAt)}
      {login && button('Konto erstellen', 'register')}
      {login && button('E-Mail bestätigen', 'verify')}
      {(verify || register) && button('Zur Anmeldung', 'login')}
      {s.screen === 'pending' && button('Abmeldung wiederholen', 'logout', 0, true)}
    </form>
    {login && <a href="/diagnose">Verbindung prüfen</a>}
  </main>;
}
