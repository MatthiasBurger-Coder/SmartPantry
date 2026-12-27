// Nur den Ursprung konfigurieren. Der API-Client besitzt die relativen Pfade.
export function backendRequest(
  base: string | undefined,
  transport = fetch,
  development = __DEV__ || process.env.EXPO_PUBLIC_LOCAL_TEST === '1'
): typeof fetch | undefined {
  if (!base || !/^https?:\/\/[^/\\?#@\s]+\/?$/.test(base)) return;
  let url: URL;
  try {
    url = new URL(base);
  } catch {
    return;
  }
  const loopback = ['127.0.0.1', 'localhost', '[::1]'].includes(url.hostname);
  if (url.protocol === 'http:' && !(development && loopback)) return;
  if (url.port === '0') return;

  return async (path, options) => {
    if (typeof path !== 'string' || !path.startsWith('/api/')) {
      throw new TypeError('Relativer API-Pfad erforderlich');
    }
    return transport(url.origin + path, options);
  };
}
