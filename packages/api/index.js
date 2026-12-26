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

export { correlatedFetch } from './correlation.js';
