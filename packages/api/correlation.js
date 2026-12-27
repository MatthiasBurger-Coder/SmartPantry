const idPattern = /^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;
const header = 'X-Correlation-ID';

// Ein Adapter kann die Kennung übernehmen, ohne HTTP-Inhalte weiterzugeben.
export function correlatedFetch(request, nextId, observe = () => {}) {
  return async (url, options = {}) => {
    const id = nextId();
    if (!idPattern.test(id)) throw new TypeError('UUIDv4 erforderlich');
    const headers = new Headers(options.headers);
    headers.set(header, id);
    let response;
    try {
      response = await request(url, { ...options, headers });
      return response;
    } finally {
      const echoed = response?.headers?.get(header);
      try {
        observe(idPattern.test(echoed) ? echoed : id);
      } catch {
        // Fehler der Telemetrie dürfen die fachliche Antwort nicht verändern.
      }
    }
  };
}

// Nur die eigenen, relativen Fachrouten des API-Clients instrumentieren.
export function businessFetch(request, nextId, report) {
  return async (url, options = {}) => {
    if (typeof url !== 'string' || !/^\/api\/(health|v1\/users)(?:[?#]|$)/.test(url)) {
      return request(url, options);
    }
    const id = nextId();
    let reported = false;
    function failure(code, correlation = id) {
      if (reported) return;
      reported = true;
      try { report(code, correlation); } catch { /* Diagnose bleibt optional. */ }
    }
    const timeout = () => failure('API_TIMEOUT');
    options.signal?.addEventListener('abort', timeout, { once: true });
    try {
      let echoed = id;
      const response = await correlatedFetch(request, () => id, value => { echoed = value; })(url, options);
      if (!response.ok) failure('API_FAILURE', echoed);
      return response;
    } catch (error) {
      failure(options.signal?.aborted ? 'API_TIMEOUT' : 'API_FAILURE');
      throw error;
    } finally {
      options.signal?.removeEventListener('abort', timeout);
    }
  };
}
