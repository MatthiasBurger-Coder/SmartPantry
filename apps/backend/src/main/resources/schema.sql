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
