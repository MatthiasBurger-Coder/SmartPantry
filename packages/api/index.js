export async function isBackendReady(request = fetch) {
  const controller = new AbortController();
  let timer;
  // Auch Adapter ohne Abort-Unterstützung dürfen die Wiederholung nicht blockieren.
  const timeout = new Promise(resolve => {
    timer = setTimeout(() => {
      resolve(false);
      controller.abort();
    }, 5000);
  });

  async function check() {
    const response = await request('/api/health', {
      cache: 'no-store',
      signal: controller.signal
    });
    return response.ok && (await response.json()).status === 'UP';
  }

  try {
    return await Promise.race([check(), timeout]);
  } catch {
    return false;
  } finally {
    clearTimeout(timer);
  }
}

export { correlatedFetch, businessFetch } from './correlation.js';

// Ein Aufrufer erzeugt je Absicht genau eine Funktion. Keine Persistenz, kein automatisches Wiederholen.
export function registrationIntent(request = fetch, nextId = () => crypto.randomUUID()) {
  const key = nextId();
  return values => request('/api/v1/users', {
    method: 'POST', headers: { 'Content-Type': 'application/json', 'Idempotency-Key': key },
    body: JSON.stringify(values)
  });
}
export { createAccount } from './account.js';
export { invitationTokenFromPath, invitationAppUrl } from './invitations.js';
export { profileLabels } from './profile.js';
export { purchaseDecision, purchaseNotice } from './purchases.js';
export { shoppingCards, stepQuantity, takeCard, correctCard } from './shoppingCards.js';
