export function isBackendReady(request?: typeof fetch): Promise<boolean>;
export function correlatedFetch(request: typeof fetch, nextId: () => string, observe?: (id: string) => void): typeof fetch;
export function registrationIntent(request?: typeof fetch, nextId?: () => string): (values: object) => Promise<Response>;
export function businessFetch(request: typeof fetch, nextId: () => string,
  report: (code: 'API_FAILURE' | 'API_TIMEOUT', id: string) => void): typeof fetch;
