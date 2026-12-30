export function isBackendReady(request?: typeof fetch): Promise<boolean>;
export function correlatedFetch(request: typeof fetch, nextId: () => string, observe?: (id: string) => void): typeof fetch;
export function registrationIntent(request?: typeof fetch, nextId?: () => string): (values: object) => Promise<Response>;
export function businessFetch(request: typeof fetch, nextId: () => string,
  report: (code: 'API_FAILURE' | 'API_TIMEOUT', id: string) => void): typeof fetch;

export type Screen = 'checking' | 'login' | 'register' | 'verify' | 'account' | 'offlineShopping' | 'pending' | 'profile';
export type LocalShoppingScope = { owner: string; home: string; membership: string; until: number };
export type ProfileField = 'displayName' | 'firstName' | 'lastName' | 'phoneNumber' |
  'street' | 'houseNumber' | 'postalCode' | 'city' | 'countryCode' | 'addressAddition';
export const profileLabels: Record<ProfileField, string>;
export type Household = { id: string; name: string; role: 'ADMIN' | 'MEMBER' };
export type DashboardOverview = {
  shopping: {total: number; today: number; shared: number; preview: (Pick<PrivateItem,'id'|'name'|'quantity'|'unit'> & {shared: boolean})[]};
  household: {name: string; role: Household['role']; members: number} | null;
  notifications: number;
};
export type AccountNotification = {
  discardedValue?: string;
  id: string; kind: 'REVIEW_OPEN_QUANTITIES' | 'SHOPPING_CONFLICT' | 'PURCHASE_BOUGHT' | 'PURCHASE_RELEASED' | 'PURCHASE_PARTLY_BOUGHT'; createdAt: string; householdId: string | null;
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
export type SharedItemInput = { name: string; quantity: number; unit: string } &
  ({recipient: 'SELF' | 'ALL'; membershipId?: never} | {recipient: 'MEMBER'; membershipId: string});
export type SharedItem = Omit<SharedItemInput, 'recipient' | 'membershipId'> & { id: string; membershipId?: string | null; recipient: 'SELF' | 'MEMBER' | 'ALL'; ownerName: string | null };
export type ShoppingEditContext = { membershipId: string; serverTime: string; receivedAt: number; versions: Record<string,number> };
export type ShoppingPosition = { id: string; name: string; quantity: number; unit: string; shares: SharedItem[]; editContext?: ShoppingEditContext };
export type ShoppingSyncState = { revision: number; trips: ShoppingTrip[]; positions: ShoppingPosition[]; versions: Record<string,number>; serverTime: string; membershipId: string };
export type ShoppingFieldChange = { eventId: string; membershipId: string; targetId: string; baseVersion: number;
  anchorTime: string | null; changedAt: string | null } & ({field: 'NAME'; value: string} | {field: 'OPEN_QUANTITY'; value: number});
export type ShoppingSyncResult = { status: 'APPLIED' | 'CONFLICT'; version: number };
export type TripQuantity = { itemId: string; quantity: number };
export type PurchaseDecision = {tripId: string; version: number; items: TripQuantity[]};
export function purchaseDecision(trip: ShoppingTrip, values: Record<string,string>): PurchaseDecision | null;
export function purchaseNotice(kind: AccountNotification['kind']): string | null;
export type ShoppingTrip = { id: string; shopperName: string; mine: boolean; status: 'OPEN' | 'COMPLETED' | 'CANCELLED';
  version: number; items: (TripQuantity & { name: string; unit: string; ownerName: string | null })[] };
export type Dissolution = { id: string; name: string; memberCount: number; personalItemCount: number;
  commonItemCount: number; reservationCount: number; version: string; trips: ShoppingTrip[] };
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
  isCurrentAccount(id: string): boolean;
  activeAccountId(): string;
  activeShoppingAccountId(): string;
  bindShoppingScope(home: string, membership: string): Promise<void>;
  localShoppingScope(): Promise<LocalShoppingScope | null>;
  restoreShoppingSession(scope: LocalShoppingScope): Promise<boolean>;
  unverifiedCartOwner(): Promise<string | null>;
  getHousehold(): Promise<Household | null>;
  getOverview(): Promise<DashboardOverview>;
  getNotifications(): Promise<AccountNotification[]>;
  householdCreation(name: string): () => Promise<Household>;
  getHouseholdMembers(): Promise<HouseholdDetails>;
  updateHouseholdName(name: string): Promise<HouseholdDetails>;
  updateHouseholdAlias(name: string | null): Promise<HouseholdDetails>;
  removeHouseholdMember(id: string): Promise<void>;
  leaveHousehold(membershipId: string): Promise<void>;
  dissolutionPreview(): Promise<Dissolution>;
  dissolveHousehold(preview: Dissolution, decisions?: PurchaseDecision[]): Promise<void>;
  getPurchaseReviews(): Promise<ShoppingTrip[]>;
  resolvePurchase(decision: PurchaseDecision): Promise<void>;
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
  shoppingRevision(home:string, member:string): Promise<{revision:number}>;
  applyShoppingCard(home:string, action:ShoppingCardAction): Promise<{code:'APPLIED'|'REPLAY';state:ShoppingSyncState}>;
  getShoppingSyncState(home: string): Promise<ShoppingSyncState>;
  syncShoppingField(home: string, change: ShoppingFieldChange): Promise<ShoppingSyncResult>;
  removeShoppingPosition(home: string, position: string): Promise<void>;
  renameShoppingPosition(home: string, position: string, name: string, context?: ShoppingEditContext): Promise<void>;
  setOwnOpenQuantity(home: string, item: string, quantity: number, context?: ShoppingEditContext): Promise<void>;
  sharedItemCreation(home: string, input: SharedItemInput & Partial<Placement>): () => Promise<SharedItem>;
  shareItem(home: string, item: string, choice?: Placement): Promise<void>;
  withdrawItem(home: string, item: string): Promise<void>;
  withdrawal(home: string, item: string): () => Promise<void>;
  getShoppingTrips(home: string): Promise<ShoppingTrip[]>;
  shoppingTripCreation(home: string, key?: string): () => Promise<ShoppingTrip>;
  setTripQuantity(home: string, trip: string, item: string, quantity: number, version?: number, eventId?: string, membershipId?: string):
    Promise<ShoppingTrip & { notice?: 'ALREADY_MARKED'; quantityTransition?: {previousVersion:number; version:number} }>;
  completeTrip(home: string, trip: string, version: number, items: TripQuantity[]): Promise<ShoppingTrip>;
  discardTrip(home: string, trip: string, version?: number): Promise<void>;
  dispose(): void;
  act(action: 'start' | 'submit' | 'logout' | 'register' | 'login' | 'verify' | 'resend' |
    'profile' | 'saveProfile' | 'cancelProfile' | 'removeAddress' | 'invalidate' |
    'background' | 'foreground'): Promise<void>;
  editProfile(field: ProfileField, value: string): void;
  edit(field: 'email' | 'password' | 'code' | 'displayName' | 'consent', value: string | boolean): void;
};

export type ShoppingCard = Omit<ShoppingPosition, 'shares'> & {
  open: number; checked: boolean; shares: (SharedItem & {open: number})[];
};
export function shoppingCards(positions: ShoppingPosition[], trips: ShoppingTrip[], query: string, filter: string):
  {cards: ShoppingCard[]; baskets: Basket[]; filters: [string,string][]};
export function stepQuantity(open: number, delta: -1 | 1): number;

export type Basket = {position:ShoppingPosition; trip:ShoppingTrip; lines:ShoppingTrip['items']; quantity:number};
export type CardInput = {positionId:string; expected:TripQuantity[]; tripId?:string; corrected?:TripQuantity[]};
export type ShoppingCardAction = CardInput & {membershipId:string; eventId:string};
export function takeCard(card:ShoppingCard):CardInput;
export function correctCard(basket:Basket, corrected?:TripQuantity[]):CardInput;
