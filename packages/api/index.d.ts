export function isBackendReady(request?: typeof fetch): Promise<boolean>;
export function correlatedFetch(request: typeof fetch, nextId: () => string, observe?: (id: string) => void): typeof fetch;
export function registrationIntent(request?: typeof fetch, nextId?: () => string): (values: object) => Promise<Response>;
export function businessFetch(request: typeof fetch, nextId: () => string,
  report: (code: 'API_FAILURE' | 'API_TIMEOUT', id: string) => void): typeof fetch;

export type Screen = 'checking' | 'login' | 'register' | 'verify' | 'account' | 'pending' | 'profile';
export type ProfileField = 'displayName' | 'firstName' | 'lastName' | 'phoneNumber' |
  'street' | 'houseNumber' | 'postalCode' | 'city' | 'countryCode' | 'addressAddition';
export const profileLabels: Record<ProfileField, string>;
export type Household = { id: string; name: string; role: 'ADMIN' | 'MEMBER' };
export type PrivateItemInput = { name: string; quantity: number; unit: string; privateNote?: string | null };
export type PrivateItem = PrivateItemInput & { id: string; privateNote: string | null };
export type AccountState = {
  profile: Record<ProfileField | 'email', string> | null;
  profileError: ProfileField | null; reloadProfile: boolean;
  screen: Screen; email: string; displayName: string; name: string; password: string; code: string;
  terms: null | { version: string; text: string }; consent: boolean;
  resendAt: number; retryAt: number; message: string; busy: boolean;
};
export function createAccount(options: {
  request: typeof fetch; uuid: () => string; android?: boolean;
  storage: {
    get(key: string): Promise<string | null>;
    set(key: string, value: string): Promise<void>;
    remove(key: string): Promise<void>;
  };
}): {
  subscribe(callback: () => void): () => void;
  snapshot(): AccountState;
  getHousehold(): Promise<Household | null>;
  householdCreation(name: string): () => Promise<Household>;
  getPrivateItems(): Promise<PrivateItem[]>;
  privateItemCreation(item: PrivateItemInput): () => Promise<PrivateItem>;
  dispose(): void;
  act(action: 'start' | 'submit' | 'logout' | 'register' | 'login' | 'verify' | 'resend' |
    'profile' | 'saveProfile' | 'cancelProfile' | 'removeAddress' | 'invalidate' |
    'background' | 'foreground'): Promise<void>;
  editProfile(field: ProfileField, value: string): void;
  edit(field: 'email' | 'password' | 'code' | 'displayName' | 'consent', value: string | boolean): void;
};
