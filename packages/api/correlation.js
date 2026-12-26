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
