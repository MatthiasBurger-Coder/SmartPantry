export async function isBackendReady(request = fetch) {
  try {
    const response = await request('/api/health', {
      cache: 'no-store',
      signal: AbortSignal.timeout(5000)
    });
    return response.ok && (await response.json()).status === 'UP';
  } catch {
    return false;
  }
}
