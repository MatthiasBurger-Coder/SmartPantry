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
export type AccountNotification = {
  id: string; kind: 'REVIEW_OPEN_QUANTITIES'; createdAt: string; householdId: string | null;
};
export type HouseholdDetails = Household & { membershipId: string; personalName: string | null;
  members: { id: string; displayName: string; role: Household['role'] }[] };
export type Invitation = { id: string; email: string; createdAt: string; expiresAt: string };
export type InvitationResult = Invitation | { invitation: Invitation; linkPath: string };
export function invitationTokenFromPath(path: string): string | null;
export function invitationAppUrl(token: string): string;
export type PrivateItemInput = { name: string; quantity: number; unit: string; privateNote?: string | null };
export type PrivateItem = PrivateItemInput & { id: string; privateNote: string | null; householdId?: string; householdName?: string };
export type Placement = { placement: 'SEPARATE' } | { placement: 'COMBINE'; positionId: string };
export type SharedItemInput = { name: string; quantity: number; unit: string; recipient: 'SELF' | 'ALL' };
export type SharedItem = Omit<SharedItemInput, 'recipient'> & { id: string; recipient: 'SELF' | 'MEMBER' | 'ALL'; ownerName: string | null };
export type ShoppingPosition = { id: string; name: string; quantity: number; unit: string; shares: SharedItem[] };
export type TripQuantity = { itemId: string; quantity: number };
export type ShoppingTrip = { id: string; shopperName: string; mine: boolean; status: 'OPEN' | 'COMPLETED' | 'CANCELLED';
  version: number; items: (TripQuantity & { name: string; unit: string; ownerName: string | null })[] };
export type Dissolution = { id: string; name: string; memberCount: number; personalItemCount: number;
  commonItemCount: number; reservationCount: number; version: string };
export type AccountState = {
  profile: Record<ProfileField | 'email', string> | null;
  profileError: ProfileField | null; reloadProfile: boolean;
  localSessionUnconfirmed: boolean;
  screen: Screen; email: string; displayName: string; name: string; password: string; code: string;
  terms: null | { version: string; text: string }; consent: boolean;
  resendAt: number; retryAt: number; message: string; busy: boolean;
};
export function createAccount(options: {
  request: typeof fetch; uuid: () => string; android?: boolean; onHouseholdExit?: () => void; onBackendContact?: () => void;
  storage: {
    get(key: string): Promise<string | null>;
    set(key: string, value: string): Promise<void>;
    remove(key: string): Promise<void>;
  };
}): {
  subscribe(callback: () => void): () => void;
  snapshot(): AccountState;
  activeAccountId(): string;
  unverifiedCartOwner(): Promise<string | null>;
  getHousehold(): Promise<Household | null>;
  getNotifications(): Promise<AccountNotification[]>;
  householdCreation(name: string): () => Promise<Household>;
  getHouseholdMembers(): Promise<HouseholdDetails>;
  updateHouseholdName(name: string): Promise<HouseholdDetails>;
  updateHouseholdAlias(name: string | null): Promise<HouseholdDetails>;
  removeHouseholdMember(id: string): Promise<void>;
  leaveHousehold(membershipId: string): Promise<void>;
  dissolutionPreview(): Promise<Dissolution>;
  dissolveHousehold(preview: Dissolution): Promise<void>;
  getInvitations(): Promise<Invitation[]>;
  invitationCreation(email: string): () => Promise<InvitationResult>;
  updateInvitation(id: string, email: string): () => Promise<InvitationResult>;
  revokeInvitation(id: string): Promise<void>;
  previewInvitation(token: string): Promise<{ householdName: string; inviterDisplayName: string }>;
  acceptInvitation(token: string): Promise<Household>;
  getPrivateItems(): Promise<PrivateItem[]>;
  privateItemCreation(item: PrivateItemInput): () => Promise<PrivateItem>;
  getSharedItems(home: string): Promise<SharedItem[]>;
  getShoppingPositions(home: string): Promise<ShoppingPosition[]>;
  renameShoppingPosition(home: string, position: string, name: string): Promise<void>;
  setOwnOpenQuantity(home: string, item: string, quantity: number): Promise<void>;
  sharedItemCreation(home: string, input: SharedItemInput & Partial<Placement>): () => Promise<SharedItem>;
  shareItem(home: string, item: string, choice?: Placement): Promise<void>;
  withdrawItem(home: string, item: string): Promise<void>;
  withdrawal(home: string, item: string): () => Promise<void>;
  getShoppingTrips(home: string): Promise<ShoppingTrip[]>;
  shoppingTripCreation(home: string): () => Promise<ShoppingTrip>;
  setTripQuantity(home: string, trip: string, item: string, quantity: number, version?: number): Promise<ShoppingTrip & { notice?: 'ALREADY_MARKED' }>;
  completeTrip(home: string, trip: string, version: number, items: TripQuantity[]): Promise<ShoppingTrip>;
  discardTrip(home: string, trip: string): Promise<void>;
  dispose(): void;
  act(action: 'start' | 'submit' | 'logout' | 'register' | 'login' | 'verify' | 'resend' |
    'profile' | 'saveProfile' | 'cancelProfile' | 'removeAddress' | 'invalidate' |
    'background' | 'foreground'): Promise<void>;
  editProfile(field: ProfileField, value: string): void;
  edit(field: 'email' | 'password' | 'code' | 'displayName' | 'consent', value: string | boolean): void;
};
