-- Staff accounts, refresh tokens and the general audit log (FR-01, FR-02, FR-25).
-- Safe to run on a database that already has some of these tables.

CREATE TABLE IF NOT EXISTS users (
    id               SERIAL PRIMARY KEY,
    name             VARCHAR(150) NOT NULL,
    initials         VARCHAR(5),
    email            VARCHAR(255) NOT NULL UNIQUE,
    password_hash    VARCHAR(255) NOT NULL,
    -- Same role names as src/config/navigation.js (ROLES).
    role             VARCHAR(30)  NOT NULL CHECK (role IN (
                        'ADMIN', 'SUPERVISOR', 'MEDICAL', 'EDUCATOR',
                        'TRAINER', 'SOCIAL_WORKER', 'SUPERVISION')),
    active           BOOLEAN      NOT NULL DEFAULT TRUE,
    -- Two-step verification with an authenticator app (TOTP).
    mfa_required     BOOLEAN      NOT NULL DEFAULT TRUE,
    mfa_secret       TEXT,
    mfa_enabled      BOOLEAN      NOT NULL DEFAULT FALSE,
    -- Lockout after 5 failed sign-ins (cahier des charges 2.3).
    failed_attempts  INTEGER      NOT NULL DEFAULT 0,
    locked_until     TIMESTAMP,
    last_login_at    TIMESTAMP,
    created_at       TIMESTAMP    NOT NULL DEFAULT CURRENT_TIMESTAMP
);

-- Refresh tokens are stored hashed; the raw token only lives in the httpOnly cookie.
CREATE TABLE IF NOT EXISTS refresh_tokens (
    id          SERIAL PRIMARY KEY,
    user_id     INTEGER     NOT NULL REFERENCES users(id) ON DELETE CASCADE,
    token_hash  CHAR(64)    NOT NULL UNIQUE,
    expires_at  TIMESTAMP   NOT NULL,
    revoked_at  TIMESTAMP,
    created_at  TIMESTAMP   NOT NULL DEFAULT CURRENT_TIMESTAMP
);
CREATE INDEX IF NOT EXISTS refresh_tokens_user_idx ON refresh_tokens(user_id);

CREATE TABLE IF NOT EXISTS audit_logs (
    id           SERIAL PRIMARY KEY,
    user_id      INTEGER REFERENCES users(id) ON DELETE SET NULL,
    role         VARCHAR(30),
    action       VARCHAR(60)  NOT NULL,
    entity_type  VARCHAR(60),
    entity_id    INTEGER,
    details      JSONB,
    ip           VARCHAR(64),
    created_at   TIMESTAMP    NOT NULL DEFAULT CURRENT_TIMESTAMP
);
CREATE INDEX IF NOT EXISTS audit_logs_created_idx ON audit_logs(created_at DESC);
