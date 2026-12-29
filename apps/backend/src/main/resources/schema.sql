CREATE TABLE IF NOT EXISTS user_account (
    id UUID PRIMARY KEY,
    display_name TEXT NOT NULL,
    email TEXT NOT NULL UNIQUE CHECK (email = LOWER(email)),
    email_verified BOOLEAN NOT NULL DEFAULT FALSE,
    pending_email TEXT,
    first_name TEXT,
    last_name TEXT,
    locale TEXT,
    timezone TEXT,
    phone_number TEXT,
    phone_type TEXT CHECK (phone_type IN ('MOBILE', 'LANDLINE')),
    phone_verified BOOLEAN NOT NULL DEFAULT FALSE,
    street TEXT,
    house_number TEXT,
    postal_code TEXT,
    city TEXT,
    country_code TEXT,
    address_addition TEXT,
    validated_by_provider BOOLEAN,
    terms_accepted_at TIMESTAMP WITH TIME ZONE NOT NULL,
    terms_version TEXT NOT NULL,
    created_at TIMESTAMP WITH TIME ZONE NOT NULL,
    updated_at TIMESTAMP WITH TIME ZONE NOT NULL,
    last_login_at TIMESTAMP WITH TIME ZONE
);

CREATE TABLE IF NOT EXISTS user_credentials (
    user_id UUID PRIMARY KEY REFERENCES user_account(id),
    password_hash TEXT NOT NULL,
    must_change_password BOOLEAN NOT NULL,
    password_changed_at TIMESTAMP WITH TIME ZONE NOT NULL,
    status TEXT NOT NULL CHECK (status IN ('PENDING_VERIFICATION', 'ACTIVE', 'LOCKED', 'DISABLED')),
    failed_login_attempts INTEGER NOT NULL,
    locked_until TIMESTAMP WITH TIME ZONE
);

COMMENT ON TABLE user_credentials IS 'UserCredentials besitzt passwordHash (password_hash),
mustChangePassword (must_change_password), passwordChangedAt (password_changed_at),
den Kontostatus status (status), failedLoginAttempts (failed_login_attempts) und lockedUntil (locked_until).';

CREATE TABLE IF NOT EXISTS registration_replay (
    scope TEXT NOT NULL,
    request_key UUID NOT NULL,
    fingerprint TEXT NOT NULL,
    result_id UUID NOT NULL,
    expires_at TIMESTAMP WITH TIME ZONE NOT NULL,
    PRIMARY KEY (scope, request_key)
);
CREATE INDEX IF NOT EXISTS replay_expiration ON registration_replay(expires_at);

-- Eine Zeile pro Konto enthält den aktuellen Code-Nachweis und seinen Versandauftrag.
CREATE TABLE IF NOT EXISTS email_challenge (
    user_id UUID PRIMARY KEY REFERENCES user_account(id),
    version UUID NOT NULL,
    issued TIMESTAMP WITH TIME ZONE NOT NULL,
    digest BYTEA NOT NULL,
    failures INTEGER NOT NULL DEFAULT 0,
    material BYTEA,
    delivery TEXT NOT NULL DEFAULT 'PENDING',
    attempts INTEGER NOT NULL DEFAULT 0,
    due TIMESTAMP WITH TIME ZONE NOT NULL
);
CREATE INDEX IF NOT EXISTS delivery_due ON email_challenge(delivery, due);

CREATE TABLE IF NOT EXISTS access_limit (
    bucket TEXT PRIMARY KEY,
    started TIMESTAMP WITH TIME ZONE NOT NULL,
    hits INTEGER NOT NULL
);

CREATE TABLE IF NOT EXISTS account_session (
    digest TEXT PRIMARY KEY,
    user_id UUID NOT NULL REFERENCES user_account(id),
    transport TEXT NOT NULL,
    created TIMESTAMP WITH TIME ZONE NOT NULL,
    touched TIMESTAMP WITH TIME ZONE NOT NULL
);
CREATE INDEX IF NOT EXISTS session_expiry ON account_session(touched);

CREATE TABLE IF NOT EXISTS household (
    id UUID PRIMARY KEY,
    name TEXT NOT NULL,
    created_by UUID NOT NULL REFERENCES user_account(id),
    creation_key UUID NOT NULL,
    creation_name TEXT NOT NULL,
    UNIQUE (created_by, creation_key)
);

CREATE TABLE IF NOT EXISTS household_member (
    user_id UUID PRIMARY KEY REFERENCES user_account(id),
    household_id UUID NOT NULL REFERENCES household(id),
    role TEXT NOT NULL CHECK (role IN ('ADMIN', 'MEMBER'))
);
CREATE INDEX IF NOT EXISTS household_members ON household_member(household_id);
ALTER TABLE household_member ADD COLUMN IF NOT EXISTS personal_name TEXT;
ALTER TABLE household_member ADD COLUMN IF NOT EXISTS membership_id UUID;
ALTER TABLE household_member ADD COLUMN IF NOT EXISTS accepted_digest TEXT;
CREATE UNIQUE INDEX IF NOT EXISTS household_membership_id ON household_member(membership_id);

-- Kontobezogener Wiederholungsschutz ohne Haushaltsnamen, Mitgliederdaten oder Listeninhalte.
CREATE TABLE IF NOT EXISTS account_household_receipt (
    owner_id UUID NOT NULL REFERENCES user_account(id) ON DELETE CASCADE,
    confirmed_request TEXT NOT NULL,
    creation_key UUID NOT NULL,
    PRIMARY KEY (owner_id,confirmed_request),
    UNIQUE (owner_id,creation_key)
);

CREATE TABLE IF NOT EXISTS household_invitation (
    id UUID PRIMARY KEY,
    household_id UUID NOT NULL REFERENCES household(id) ON DELETE CASCADE,
    creation_key UUID NOT NULL,
    recipient TEXT NOT NULL,
    token_digest TEXT UNIQUE,
    created_at TIMESTAMP WITH TIME ZONE NOT NULL,
    expires_at TIMESTAMP WITH TIME ZONE NOT NULL,
    UNIQUE (household_id, creation_key)
);
CREATE INDEX IF NOT EXISTS household_invitation_expiry ON household_invitation(household_id, expires_at);
ALTER TABLE household_invitation ADD COLUMN IF NOT EXISTS replaces_id UUID;
ALTER TABLE household_invitation ADD COLUMN IF NOT EXISTS inviter_id UUID REFERENCES user_account(id);

CREATE TABLE IF NOT EXISTS private_list_item (
    id UUID PRIMARY KEY,
    owner_id UUID NOT NULL REFERENCES user_account(id) ON DELETE CASCADE,
    creation_key UUID,
    name TEXT NOT NULL,
    quantity NUMERIC(12,3) NOT NULL CHECK (quantity > 0),
    unit TEXT NOT NULL,
    private_note TEXT,
    created_at TIMESTAMP WITH TIME ZONE NOT NULL,
    UNIQUE (owner_id, creation_key)
);
CREATE INDEX IF NOT EXISTS private_list_item_owner ON private_list_item(owner_id, created_at, id);

ALTER TABLE private_list_item ADD COLUMN IF NOT EXISTS household_id UUID REFERENCES household(id);
ALTER TABLE private_list_item ADD COLUMN IF NOT EXISTS position_id UUID;
ALTER TABLE private_list_item ADD COLUMN IF NOT EXISTS created_by UUID REFERENCES user_account(id) ON DELETE SET NULL;
CREATE INDEX IF NOT EXISTS shared_personal_items ON private_list_item(household_id, owner_id);

CREATE TABLE IF NOT EXISTS household_common_item (
    id UUID PRIMARY KEY,
    household_id UUID NOT NULL REFERENCES household(id) ON DELETE CASCADE,
    name TEXT NOT NULL,
    quantity NUMERIC(12,3) NOT NULL CHECK (quantity > 0),
    unit TEXT NOT NULL,
    created_at TIMESTAMP WITH TIME ZONE NOT NULL
);
CREATE INDEX IF NOT EXISTS common_items_by_household ON household_common_item(household_id, created_at, id);
ALTER TABLE household_common_item ADD COLUMN IF NOT EXISTS position_id UUID;
ALTER TABLE household_common_item ADD COLUMN IF NOT EXISTS created_by UUID REFERENCES user_account(id) ON DELETE SET NULL;

-- Der Schlüssel gehört zum erstellenden Konto, auch wenn ein Bedarf später den Besitzer wechselt.
CREATE TABLE IF NOT EXISTS shopping_item_intent (
    actor_id UUID NOT NULL REFERENCES user_account(id) ON DELETE CASCADE,
    creation_key UUID NOT NULL,
    result_id UUID NOT NULL,
    household_id UUID,
    recipient TEXT NOT NULL CHECK (recipient IN ('SELF', 'ALL')),
    PRIMARY KEY (actor_id, creation_key)
);
ALTER TABLE shopping_item_intent ADD COLUMN IF NOT EXISTS original_name TEXT;
ALTER TABLE shopping_item_intent ADD COLUMN IF NOT EXISTS original_quantity NUMERIC(12,3);
ALTER TABLE shopping_item_intent ADD COLUMN IF NOT EXISTS original_unit TEXT;
ALTER TABLE shopping_item_intent ADD COLUMN IF NOT EXISTS placement TEXT;
ALTER TABLE shopping_item_intent ADD COLUMN IF NOT EXISTS target_position UUID;
ALTER TABLE shopping_item_intent ADD COLUMN IF NOT EXISTS target_membership UUID;
-- Für frühere Einträge den Urheber nur aus dem ursprünglichen Erstellauftrag übernehmen.
UPDATE private_list_item SET created_by=(SELECT i.actor_id FROM shopping_item_intent i WHERE i.result_id=private_list_item.id)
WHERE created_by IS NULL AND EXISTS (SELECT 1 FROM shopping_item_intent i WHERE i.result_id=private_list_item.id);
UPDATE private_list_item SET created_by=owner_id WHERE created_by IS NULL AND creation_key IS NOT NULL;
UPDATE household_common_item SET created_by=(SELECT i.actor_id FROM shopping_item_intent i WHERE i.result_id=household_common_item.id)
WHERE created_by IS NULL AND EXISTS (SELECT 1 FROM shopping_item_intent i WHERE i.result_id=household_common_item.id);

CREATE TABLE IF NOT EXISTS shopping_share_withdrawal (
    actor_id UUID NOT NULL REFERENCES user_account(id) ON DELETE CASCADE,
    creation_key UUID NOT NULL,
    household_id UUID NOT NULL REFERENCES household(id) ON DELETE CASCADE,
    item_id UUID NOT NULL,
    PRIMARY KEY (actor_id, creation_key)
);

CREATE TABLE IF NOT EXISTS shopping_trip (
    id UUID PRIMARY KEY,
    household_id UUID NOT NULL REFERENCES household(id) ON DELETE CASCADE,
    shopper_id UUID NOT NULL REFERENCES user_account(id),
    version BIGINT NOT NULL DEFAULT 0,
    status TEXT NOT NULL CHECK (status IN ('OPEN','COMPLETED','CANCELLED')),
    open_slot BOOLEAN,
    CHECK ((status = 'OPEN' AND open_slot IS TRUE) OR (status <> 'OPEN' AND open_slot IS NULL))
);
ALTER TABLE shopping_trip ADD COLUMN IF NOT EXISTS creation_key UUID;
ALTER TABLE shopping_trip ADD COLUMN IF NOT EXISTS admin_review BOOLEAN NOT NULL DEFAULT FALSE;
ALTER TABLE shopping_trip ADD COLUMN IF NOT EXISTS review_receipt TEXT;
ALTER TABLE shopping_trip ADD COLUMN IF NOT EXISTS review_group UUID NOT NULL DEFAULT '00000000-0000-0000-0000-000000000000';
ALTER TABLE shopping_trip DROP CONSTRAINT IF EXISTS shopping_trip_household_id_shopper_id_open_slot_key;
CREATE UNIQUE INDEX IF NOT EXISTS shopping_trip_active_member ON shopping_trip(household_id,shopper_id,open_slot,review_group);
CREATE UNIQUE INDEX IF NOT EXISTS shopping_trip_creation ON shopping_trip(household_id, shopper_id, creation_key);
CREATE TABLE IF NOT EXISTS shopping_trip_item (
    trip_id UUID NOT NULL REFERENCES shopping_trip(id) ON DELETE CASCADE,
    item_id UUID NOT NULL,
    quantity NUMERIC(12,3) NOT NULL CHECK (quantity > 0),
    name TEXT NOT NULL,
    unit TEXT NOT NULL,
    owner_name TEXT,
    PRIMARY KEY (trip_id, item_id)
);
CREATE INDEX IF NOT EXISTS shopping_trip_item_demand ON shopping_trip_item(item_id, trip_id);
CREATE TABLE IF NOT EXISTS shopping_trip_change (
    trip_id UUID NOT NULL REFERENCES shopping_trip(id) ON DELETE CASCADE,
    membership_id UUID NOT NULL,
    event_id UUID NOT NULL,
    item_id UUID NOT NULL,
    quantity NUMERIC(12,3) NOT NULL,
    trip_version BIGINT NOT NULL,
    previous_version BIGINT NOT NULL,
    result_version BIGINT NOT NULL,
    PRIMARY KEY (membership_id,event_id)
);

-- Eine Sequenz ordnet Änderungen derselben offenen Menge bzw. Bezeichnung dauerhaft.
CREATE SEQUENCE IF NOT EXISTS shopping_change_sequence;
CREATE TABLE IF NOT EXISTS shopping_field_event (
    household_id UUID NOT NULL REFERENCES household(id) ON DELETE CASCADE,
    actor_id UUID NOT NULL REFERENCES user_account(id) ON DELETE CASCADE,
    membership_id UUID NOT NULL,
    event_id UUID NOT NULL,
    target_id UUID NOT NULL,
    field_name TEXT NOT NULL,
    proposed TEXT NOT NULL,
    base_version BIGINT NOT NULL,
    anchor_time TEXT,
    changed_at TEXT,
    effective_ms BIGINT NOT NULL,
    seq BIGINT NOT NULL UNIQUE,
    result_version BIGINT NOT NULL,
    applied BOOLEAN NOT NULL,
    notice_id UUID,
    PRIMARY KEY (household_id,actor_id,event_id)
);
CREATE INDEX IF NOT EXISTS shopping_field_history ON shopping_field_event(household_id,field_name,target_id,applied,seq);
CREATE INDEX IF NOT EXISTS shopping_field_notice ON shopping_field_event(notice_id);
ALTER TABLE shopping_field_event ADD COLUMN IF NOT EXISTS effective_sub_ms INTEGER NOT NULL DEFAULT 0;
CREATE TABLE IF NOT EXISTS shopping_quantity_barrier (
    household_id UUID NOT NULL REFERENCES household(id) ON DELETE CASCADE,
    item_id UUID NOT NULL,
    seq BIGINT NOT NULL,
    PRIMARY KEY (household_id,item_id)
);

CREATE TABLE IF NOT EXISTS account_notification (
    id UUID PRIMARY KEY,
    recipient_id UUID NOT NULL REFERENCES user_account(id) ON DELETE CASCADE,
    household_id UUID REFERENCES household(id) ON DELETE SET NULL,
    kind TEXT NOT NULL,
    created_at TIMESTAMP WITH TIME ZONE NOT NULL DEFAULT CURRENT_TIMESTAMP
);
CREATE INDEX IF NOT EXISTS account_notifications_by_recipient ON account_notification(recipient_id, created_at);
ALTER TABLE account_notification DROP CONSTRAINT IF EXISTS account_notification_kind_check;
ALTER TABLE account_notification ADD CONSTRAINT account_notification_kind_check CHECK (kind IN
        ('REVIEW_OPEN_QUANTITIES','SHOPPING_CONFLICT','PURCHASE_BOUGHT','PURCHASE_RELEASED','PURCHASE_PARTLY_BOUGHT'));

CREATE TABLE IF NOT EXISTS shopping_revision (
    household_id UUID PRIMARY KEY REFERENCES household(id) ON DELETE CASCADE,
    revision BIGINT NOT NULL
);
CREATE TABLE IF NOT EXISTS shopping_card_action (
    household_id UUID NOT NULL REFERENCES household(id) ON DELETE CASCADE,
    membership_id UUID NOT NULL,
    event_id UUID NOT NULL,
    payload TEXT NOT NULL,
    PRIMARY KEY (household_id,membership_id,event_id)
);
