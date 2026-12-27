// Nur der Sitzungsadapter darf auf das geschützte native Token zugreifen.
const identityId = /^[a-f0-9]{8}-[a-f0-9]{4}-4[a-f0-9]{3}-[89ab][a-f0-9]{3}-[a-f0-9]{12}$/i;
const blank = { password: '', code: '', displayName: '', consent: false, terms: null };
const pending = 'sp-logout';
const credential = 'sp-token';

export function createAccount({ request, storage, uuid, android = false }) {
  let state = { ...blank, screen: 'checking', email: '', message: '', busy: false,
    name: '', resendAt: 0, retryAt: 0 };
  const listeners = new Set();
  let intent;
  function set(values) {
    state = { ...state, ...values };
    listeners.forEach(callback => callback());
  }
  function navigate(screen, message = '') {
    intent = undefined;
    set({ ...blank, screen, message, name: '', retryAt: 0 });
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
      const data = [200, 201, 409].includes(response.status) ? await response.json() : {};
      return { status: response.status, data, wait };
    } finally { clearTimeout(timeout); }
  }
  async function session(method, body) {
    const headers = { 'X-Client': android ? 'android' : 'web' };
    if (android && method !== 'POST') {
      const token = await storage.get(credential);
      if (!token) return { status: 401 };
      headers.Authorization = 'Bearer ' + token;
    }
    return send('session', method, body, headers);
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
    if (await storage.get(pending)) return logout();
    const body = login ? { email: state.email, password: state.password } : undefined;
    set({ password: '', name: '' });
    const { status, data, wait } = await session(login ? 'POST' : 'GET', body);
    if (status === 401) {
      if (android) await storage.remove(credential);
      return navigate('login', login ? 'Anmeldung fehlgeschlagen. Prüfe deine Angaben und die Bestätigung.' : '');
    }
    if (status === 429) return throttle(wait);
    if (status !== 200 || !identityId.test(data.id) || !data.displayName) throw Error();
    if (login && android) {
      if (!data.token) throw Error();
      await storage.set(credential, data.token);
    }
    navigate('account');
    set({ name: data.displayName });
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
    if (state.busy) return;
    set({ busy: true, message: '' });
    try {
      switch (action) {
        case 'start': return await authenticate(false);
        case 'logout': return await logout();
        case 'register': return await terms('');
        case 'submit': return await submit();
        case 'resend': return await resend();
        default: navigate(action);
      }
    } catch {
      if (state.screen === 'pending') set({ message: 'Abmeldung noch nicht bestätigt. Verbindung prüfen.' });
      else if (state.screen === 'verify') set({ message: 'Ergebnis ungewiss. Versuche die Anmeldung oder wiederhole die Anfrage manuell.' });
      else if (state.screen === 'checking') navigate('login', 'Sitzung nicht geprüft. Verbindung prüfen.');
      else set({ message: 'Keine sichere Antwort. Prüfe die Verbindung und versuche es erneut.' });
    } finally { set({ busy: false }); }
  }
  return {
    subscribe(callback) { listeners.add(callback); return () => listeners.delete(callback); },
    snapshot: () => state, act,
    edit(field, value) {
      if (state.busy || state[field] === value) return;
      intent = undefined;
      set({ [field]: value, message: '' });
    }
  };
}
