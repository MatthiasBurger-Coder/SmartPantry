import { changes, draft, emptyAddress, invalid } from './profile.js';

// Nur der Sitzungsadapter darf auf das geschützte native Token zugreifen.
const identityId = /^[a-f0-9]{8}-[a-f0-9]{4}-4[a-f0-9]{3}-[89ab][a-f0-9]{3}-[a-f0-9]{12}$/i;
const blank = { password: '', code: '', displayName: '', consent: false, terms: null,
  profile: null, profileError: null, reloadProfile: false, localSessionUnconfirmed: false };
const pending = 'sp-logout';
const credential = 'sp-token';
// Frühere Versionen legten nur das Token im nativen SecureStore ab.
function nativeCredential(raw) {
  if (!raw?.startsWith('{')) return { token: raw };
  try {
    const saved = JSON.parse(raw);
    if (typeof saved.token === 'string' && identityId.test(saved.owner)) return saved;
  } catch { /* Beschädigte Einträge können keine Sitzung öffnen. */ }
  return {};
}

export function createAccount({ request, storage, uuid, android = false, onHouseholdExit, onBackendContact }) {
  let state = { ...blank, screen: 'checking', email: '', message: '', busy: false,
    name: '', resendAt: 0, retryAt: 0 };
  const listeners = new Set();
  let intent;
  let original;
  let revision = 0;
  let owner, suspended, deadline, timer;
  let background = false;
  function set(values) {
    state = { ...state, ...values };
    listeners.forEach(callback => callback());
  }
  function navigate(screen, message = '') {
    clearTimeout(timer);
    owner = suspended = deadline = undefined;
    original = undefined;
    intent = undefined;
    set({ ...blank, screen, message, name: '', retryAt: 0 });
  }
  function expire() {
    revision++;
    navigate('login', 'Sitzung abgelaufen. Bitte erneut anmelden.');
    set({ email: '', busy: false });
  }
  function arm(until) {
    clearTimeout(timer);
    deadline = until;
    const remaining = until - Date.now();
    if (remaining <= 0) {
      expire();
      return false;
    }
    timer = setTimeout(expire, Math.min(remaining, 2147483647));
    timer?.unref?.();
    return true;
  }
  function suspend() {
    if (!owner) return;
    revision++;
    // Bei unterbrochenem Speichern den Ausgang erst durch erneutes Laden klären.
    if (state.screen === 'profile' && state.profile) {
      suspended = state.busy ? { ...state, reloadProfile: true, profileError: null,
        message: 'Ergebnis ungewiss. Bitte Profil neu laden.' } : state;
    }
    set({ ...blank, screen: 'checking', name: '', email: '', message: '', busy: false });
  }
  async function send(path, method = 'GET', body, headers = {}) {
    const controller = new AbortController();
    const timeout = setTimeout(() => controller.abort(), 12000);
    try {
      if (body) headers['Content-Type'] = 'application/json';
      const response = await request('/api/v1/' + path, {
        method, headers, signal: controller.signal, credentials: android ? 'omit' : 'same-origin',
        redirect: 'error', body: body && JSON.stringify(body)
      });
      const wait = Number(response.headers.get('Retry-After')) || 60;
      const read = [200, 201, 409].includes(response.status) || (path === 'me/profile' && response.status === 400);
      const data = read ? await response.json() : {};
      const ttl = response.headers.get('X-Session-Remaining-Ms');
      const lifetime = ttl == null ? 1800000 : Number(ttl);
      return { status: response.status, data, wait, lifetime: Number.isSafeInteger(lifetime) ? lifetime : 0 };
    } finally { clearTimeout(timeout); }
  }
  async function session(method, body, path = 'session', current = revision, extraHeaders = {}) {
    const headers = { ...extraHeaders, 'X-Client': android ? 'android' : 'web' };
    if (android && !(path === 'session' && method === 'POST')) {
      const { token } = nativeCredential(await storage.get(credential));
      if (!token || current !== revision) return { status: 401 };
      headers.Authorization = 'Bearer ' + token;
    }
    // Ab dem Versand rechnen, damit die Übertragung die Frist nicht verlängert.
    const sent = Date.now();
    const result = await send(path, method, body, headers);
    return { ...result, until: sent + result.lifetime };
  }
  const householdPath = 'me/household';
  const itemsPath = 'me/shopping-list/items';
  const invitationsPath = householdPath + '/invitations';
  const sharedItemsPath = id => 'households/' + encodeURIComponent(id) + '/shopping-list/items';
  const positionsPath = id => 'households/' + encodeURIComponent(id) + '/shopping-list/positions';
  const tripsPath = id => 'households/' + encodeURIComponent(id) + '/shopping-trips';
  const tripPath = (home, trip) => tripsPath(home) + '/' + encodeURIComponent(trip);
  const sharingPath = (home, item) => sharedItemsPath(home) + '/' + encodeURIComponent(item) + '/sharing';
  function writeIntent(path, method, input) {
    const current = revision;
    const key = uuid();
    const body = input === undefined ? undefined : { ...input };
    return () => resource(path, method, current, body, { 'Idempotency-Key': key });
  }
  function requireActive(current) {
    if (deadline !== undefined && Date.now() >= deadline) expire();
    if (!owner || background || state.screen !== 'account' || current !== revision)
      throw new Error('Bitte die aktuelle Sitzung prüfen.');
  }
  async function resource(path, method, current, body, headers = {}) {
    requireActive(current);
    let result;
    try {
      result = await session(method, body, path, current, { ...headers, 'X-Correlation-ID': uuid() });
    } catch {
      requireActive(current);
      throw Object.assign(new Error(method !== 'GET'
        ? 'Speichern wurde nicht bestätigt. Bitte erneut laden oder unverändert wiederholen.'
        : 'Daten konnten nicht geladen werden. Bitte prüfe die Verbindung.'), { code: 'CONNECTION_UNCONFIRMED' });
    }
    requireActive(current);
    if (result.status === 401) {
      expire();
      throw new Error('Sitzung abgelaufen. Bitte erneut anmelden.');
    }
    if (result.status === 409) {
      const conflicts = {
        MATCH_FOUND: 'Diesen Artikel gibt es bereits. Wähle eine Position oder füge ihn separat hinzu.',
        POSITION_CHANGED: 'Die gewählte Position wurde geändert. Prüfe die verfügbaren Positionen erneut.',
        QUANTITY_LIMIT: 'Die offenen und bereits abgehakten Mengen überschreiten zusammen die zulässige Gesamtmenge.',
        HOUSEHOLD_CLOSED: 'Dieser Haushalt wurde inzwischen aufgelöst.',
        ACTIVE_TRIP: 'Du hast bereits einen offenen Einkauf. Bitte lade ihn erneut.',
        QUANTITY_UNAVAILABLE: 'Diese Menge ist bereits in einem anderen Einkauf belegt.',
        TRIP_CHANGED: 'Der Einkauf wurde inzwischen geändert. Bitte prüfe die aktuelle Auswahl.',
        TRIP_CLOSED: 'Dieser Einkauf ist bereits beendet.',
        ITEM_RESERVED: 'Dieser Anteil ist bereits für einen Einkauf abgehakt.',
        ACTIVE_PURCHASES: 'Es gibt noch abgehakte Mengen. Bitte zuerst die betroffenen Einkäufe klären.',
        DISSOLUTION_CHANGED: 'Die Folgen haben sich geändert. Bitte öffne die Vorschau erneut.',
        ALREADY_IN_HOUSEHOLD: 'Du gehörst bereits zu einem Haushalt.',
        INVITATION_CLOSED: 'Die Einladung ist nicht mehr offen.'
      };
      const code = result.data?.code;
      const message = Object.hasOwn(conflicts, code) ? conflicts[code] : 'Der Vorgang wurde bereits mit anderen Angaben begonnen.';
      throw Object.assign(new Error(message), { status: 409, code });
    }
    if (method === 'GET' && [403, 404].includes(result.status) && (path === householdPath + '/details' ||
      /^households\/[^/]+\/(?:shopping-list\/items|shopping-trips)$/.test(path))) onHouseholdExit?.();
    if (result.status === 403) throw Object.assign(new Error('Dein Konto hat für diesen Vorgang keine Berechtigung.'), { status: 403 });
    if (result.status === 410) throw new Error('Die Einladung ist ungültig oder abgelaufen. Bitte fordere einen neuen Link an.');
    if (result.status === 404) throw Object.assign(new Error('Der Eintrag ist für dein Konto nicht verfügbar.'), { status: 404 });
    if (result.status === 400) throw new Error('Bitte prüfe die Eingaben.');
    if (![200, 201, 204].includes(result.status))
      throw new Error('Anfrage fehlgeschlagen. Bitte erneut laden.');
    if (!arm(result.until)) throw new Error('Sitzung abgelaufen.');
    if (result.status === 204 && (path === householdPath || path.startsWith(householdPath + '/membership/') ||
      path === householdPath + '/dissolution')) onHouseholdExit?.();
    onBackendContact?.();
    return result.status === 204 ? null : result.data;
  }
  async function logout() {
    navigate('pending', 'Abmeldung noch nicht bestätigt. Verbindung prüfen.');
    await storage.set(pending, '1');
    const { status } = await session('DELETE');
    if (status !== 204 && status !== 401) return;
    if (android) await storage.remove(credential);
    await storage.remove(pending);
    navigate('login', 'Du bist abgemeldet.');
  }
  async function authenticate(login) {
    const current = revision;
    if (await storage.get(pending)) return logout();
    if (current !== revision) return;
    const body = login ? { email: state.email, password: state.password } : undefined;
    set({ password: '', name: '' });
    const { status, data, wait, until } = await session(login ? 'POST' : 'GET', body);
    if (current !== revision) return;
    if (status === 401) {
      if (android) await storage.remove(credential);
      return navigate('login', login ? 'Anmeldung fehlgeschlagen. Prüfe deine Angaben und die Bestätigung.' : '');
    }
    if (status === 429) return throttle(wait);
    if (status !== 200 || !identityId.test(data.id) || !data.displayName) throw Error();
    if (android) {
      const saved = nativeCredential(await storage.get(credential));
      if (current !== revision) return;
      const token = login ? data.token : saved.token;
      if (!token) throw Error();
      await storage.set(credential, JSON.stringify({ token, owner: data.id, until }));
      if (current !== revision) return;
    }
    const restore = data.id === owner ? suspended : undefined;
    if (!arm(until)) return;
    owner = data.id;
    suspended = undefined;
    if (!restore) original = undefined;
    if (restore) set({ ...restore, busy: true, name: data.displayName });
    else set({ ...blank, screen: 'account', name: data.displayName, email: '', message: '' });
    if (background) suspend();
  }
  function closeProfile(message = '', name = state.name) {
    original = undefined;
    set({ ...blank, screen: 'account', name, message });
  }
  async function profile(save, current) {
    if (!['account', 'profile'].includes(state.screen)) return;
    let body;
    if (save) {
      if (!state.profile || state.reloadProfile) return;
      const result = changes(original, state.profile);
      if (!result.patch) return set(result);
      body = result.patch;
      if (!Object.keys(body).length) return closeProfile();
    } else {
      original = undefined;
      set({ ...blank, screen: 'profile' });
    }
    const { status, data, until } = await session(save ? 'PATCH' : 'GET', body, 'me/profile', current);
    if (current !== revision) return;
    if (status === 401) {
      navigate('login', 'Sitzung abgelaufen. Bitte erneut anmelden.');
      if (android) await storage.remove(credential);
      return;
    }
    if (save && status === 400) return set(invalid(data.fields?.[0]));
    if (status !== 200) throw Error();
    if (!arm(until)) return;
    original = draft(data);
    if (save) return closeProfile('Profil gespeichert.', original.displayName);
    set({ profile: original, name: original.displayName });
  }
  function throttle(seconds, key = 'retryAt') {
    set({ [key]: Date.now() + seconds * 1000, message: 'Zu viele Versuche. Bitte warte kurz.' });
  }
  async function terms(message) {
    navigate('register', message);
    const { status, data } = await send('terms');
    if (status !== 200 || !data.text || !data.version) throw Error();
    set({ terms: data });
  }
  async function submit() {
    const { screen, email, password, code, displayName, consent, terms: active } = state;
    if (Date.now() < state.retryAt) return;
    if (screen === 'register' && !consent) return set({ message: 'Bitte stimme den Bedingungen zu.' });
    if (!/^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(email.trim())) return set({ message: 'Bitte prüfe die E-Mail-Adresse.' });
    if (screen === 'verify') {
      if (!/^\d{8}$/.test(code)) return set({ message: 'Bitte gib acht Ziffern ein.' });
      const { status, wait } = await send('email-verifications', 'POST', { email, code });
      if (status === 204) return navigate('login', 'E-Mail bestätigt. Du kannst dich jetzt anmelden.');
      if (status === 429) return throttle(wait);
      return set({ message: status === 422 ? 'Code ungültig oder abgelaufen. Prüfe ihn oder fordere einen neuen an.' :
        'Bestätigung fehlgeschlagen. Bitte erneut versuchen.' });
    }
    if (screen === 'login') return authenticate(true);
    if (screen !== 'register' || !active) return;
    if (!displayName.trim() || !password.trim() || [...password].length < 15 || [...password].length > 256)
      return set({ message: 'Anzeigename und Passwort mit 15 bis 256 Zeichen erforderlich.' });
    if (!intent || Date.now() >= intent.until) intent = { key: uuid(), until: Date.now() + 86400000 };
    const { status, data } = await send('users', 'POST', { email, displayName, password, termsAccepted: true },
      { 'Terms-Version': active.version, 'Idempotency-Key': intent.key });
    if (status === 201 && identityId.test(data.id)) {
      navigate('verify', 'Prüfe dein Postfach.');
      return set({ resendAt: Date.now() + 60000 });
    }
    if (data.code === 'TERMS_CHANGED') return terms('Die Bedingungen haben sich geändert. Bitte erneut zustimmen.');
    if (data.code === 'EMAIL_CONFLICT') return navigate('login', 'Adresse bereits registriert. Anmelden oder E-Mail bestätigen.');
    set({ message: data.code === 'IDEMPOTENCY_IN_PROGRESS' ? 'Anfrage läuft. Wiederhole sie gleich unverändert.' :
      'Registrierung fehlgeschlagen. Prüfe die Angaben und versuche es erneut.' });
  }
  async function resend() {
    if (Date.now() < state.resendAt) return;
    set({ code: '' });
    const { status, wait } = await send('email-verifications/resend', 'POST', { email: state.email });
    if (status === 429) return throttle(wait, 'resendAt');
    if (status !== 202) return set({ message: 'Bitte Adresse prüfen und erneut versuchen.' });
    set({ resendAt: Date.now() + 60000, message: 'Falls eine Bestätigung aussteht, prüfe dein Postfach.' });
  }
  async function act(action) {
    if (action === 'background') {
      background = true;
      return suspend();
    }
    if (deadline !== undefined && Date.now() >= deadline) expire();
    if (action === 'foreground') {
      background = false;
      if (!owner || state.screen !== 'checking') return;
      action = 'start';
    }
    if (action === 'invalidate') {
      revision++;
      navigate('login');
      return set({ email: '', busy: false });
    }
    const leave = state.screen === 'profile' && (action === 'logout' || action === 'cancelProfile');
    if (state.busy && !leave) return;
    const current = ++revision;
    set({ busy: true, message: '' });
    try {
      switch (action) {
        case 'profile': return await profile(false, current);
        case 'saveProfile': return await profile(true, current);
        case 'cancelProfile': if (leave) closeProfile(); return;
        case 'removeAddress':
          if (state.profile) set({ profile: { ...state.profile, ...emptyAddress }, profileError: null });
          return;
        case 'start': return await authenticate(false);
        case 'logout': return await logout();
        case 'register': return await terms('');
        case 'submit': return await submit();
        case 'resend': return await resend();
        default: navigate(action);
      }
    } catch {
      if (current !== revision) return;
      if (state.screen === 'profile') set({ reloadProfile: true, profileError: null,
        message: action === 'saveProfile' ? 'Ergebnis ungewiss. Bitte Profil neu laden.' :
          'Profil konnte nicht geladen werden. Bitte erneut laden.' });
      else if (state.screen === 'pending') set({ message: 'Abmeldung noch nicht bestätigt. Verbindung prüfen.' });
      else if (state.screen === 'verify') set({ message: 'Ergebnis ungewiss. Versuche die Anmeldung oder wiederhole die Anfrage manuell.' });
      else if (state.screen === 'checking') {
        navigate('login', 'Sitzung nicht geprüft. Verbindung prüfen.');
        if (android && action === 'start') set({ localSessionUnconfirmed: true });
      }
      else set({ message: 'Keine sichere Antwort. Prüfe die Verbindung und versuche es erneut.' });
    } finally { if (current === revision) set({ busy: false }); }
  }
  return {
    subscribe(callback) { listeners.add(callback); return () => listeners.delete(callback); },
    snapshot: () => state, act,
    activeAccountId() { requireActive(revision); return owner; },
    async unverifiedCartOwner() {
      const current = revision;
      if (!android || background || !state.localSessionUnconfirmed || state.screen !== 'login' ||
          await storage.get(pending)) return null;
      const saved = nativeCredential(await storage.get(credential));
      return current === revision && !background && state.localSessionUnconfirmed && state.screen === 'login'
        && Number.isFinite(saved.until) && saved.until > Date.now() ? saved.owner ?? null : null;
    },
    getHousehold: () => resource(householdPath, 'GET', revision),
    getNotifications: () => resource('me/notifications', 'GET', revision),
    householdCreation: name => writeIntent(householdPath, 'POST', { name }),
    getHouseholdMembers: () => resource(householdPath + '/details', 'GET', revision),
    updateHouseholdName: name => resource(householdPath, 'PATCH', revision, { name }),
    updateHouseholdAlias: personalName => resource(householdPath, 'PATCH', revision, { personalName }),
    removeHouseholdMember: id => resource(householdPath + '/members/' + encodeURIComponent(id), 'DELETE', revision),
    leaveHousehold: id => resource(householdPath + '/membership/' + encodeURIComponent(id), 'DELETE', revision),
    dissolutionPreview: () => resource(householdPath + '/dissolution', 'GET', revision),
    dissolveHousehold: ({ id, version }) => resource(householdPath + '/dissolution', 'POST', revision, { id, version, confirm: true }),
    getInvitations: () => resource(invitationsPath, 'GET', revision),
    invitationCreation: email => writeIntent(invitationsPath, 'POST', { email }),
    updateInvitation: (id, email) => writeIntent(invitationsPath + '/' + encodeURIComponent(id), 'PATCH', { email }),
    revokeInvitation: id => resource(invitationsPath + '/' + encodeURIComponent(id), 'DELETE', revision),
    previewInvitation: token => resource('invitations/preview', 'POST', revision, { token }),
    acceptInvitation: token => resource('invitations/accept', 'POST', revision, { token }),
    getPrivateItems: () => resource(itemsPath, 'GET', revision),
    privateItemCreation: input => writeIntent(itemsPath, 'POST', input),
    getSharedItems: home => resource(sharedItemsPath(home), 'GET', revision),
    getShoppingPositions: home => resource(positionsPath(home), 'GET', revision),
    renameShoppingPosition: (home, position, name) =>
      resource(positionsPath(home) + '/' + encodeURIComponent(position), 'PATCH', revision, { name }),
    setOwnOpenQuantity: (home, item, quantity) =>
      resource(sharedItemsPath(home) + '/' + encodeURIComponent(item) + '/open-quantity', 'PUT', revision, { quantity }),
    sharedItemCreation: (home, input) => writeIntent(sharedItemsPath(home), 'POST', input),
    shareItem: (home, item, choice) => resource(sharingPath(home, item), 'PUT', revision, choice),
    withdrawItem: (home, item) => resource(sharingPath(home, item), 'DELETE', revision),
    withdrawal: (home, item) => writeIntent(sharingPath(home, item), 'DELETE'),
    getShoppingTrips: home => resource(tripsPath(home), 'GET', revision),
    shoppingTripCreation: home => writeIntent(tripsPath(home), 'POST'),
    setTripQuantity: (home, trip, item, quantity, version) =>
      resource(tripPath(home, trip) + '/items/' + encodeURIComponent(item), 'PUT', revision, { quantity, version }),
    completeTrip: (home, trip, version, items) => resource(tripPath(home, trip) + '/complete', 'POST', revision, { version, items }),
    discardTrip: (home, trip) => resource(tripPath(home, trip), 'DELETE', revision),
    dispose() {
      revision++;
      clearTimeout(timer);
      owner = suspended = deadline = original = undefined;
      state = { ...state, ...blank, screen: 'checking', busy: false, email: '', name: '' };
    },
    editProfile(field, value) {
      if (state.busy || !state.profile || state.reloadProfile) return;
      set({ profile: { ...state.profile, [field]: value }, profileError: null, message: '' });
    },
    edit(field, value) {
      if (state.busy || state[field] === value) return;
      intent = undefined;
      set({ [field]: value, message: '' });
    }
  };
}
