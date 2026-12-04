-- Family portal (FR-18, FR-19, US-17, US-18).
-- A guardian asks for access with the child's file number and birth date. The account
-- exists but cannot sign in until the supervisor has checked the documents (VERIFIED).
-- A guardian sees a summary only: never medical notes, incident details or another resident.

ALTER TABLE users DROP CONSTRAINT IF EXISTS users_role_check;
ALTER TABLE users ADD CONSTRAINT users_role_check CHECK (role IN (
    'ADMIN', 'SUPERVISOR', 'MEDICAL', 'EDUCATOR',
    'TRAINER', 'SOCIAL_WORKER', 'SUPERVISION', 'GUARDIAN'));

CREATE TABLE IF NOT EXISTS guardian_links (
    id                SERIAL PRIMARY KEY,
    user_id           INTEGER      NOT NULL REFERENCES users(id) ON DELETE CASCADE,
    resident_id       INTEGER      NOT NULL REFERENCES residents(id) ON DELETE CASCADE,
    relationship      VARCHAR(30)  NOT NULL
                      CHECK (relationship IN ('MOTHER', 'FATHER', 'LEGAL_GUARDIAN', 'GRANDPARENT', 'SIBLING', 'OTHER')),
    phone             VARCHAR(30),
    status            VARCHAR(10)  NOT NULL DEFAULT 'PENDING' CHECK (status IN ('PENDING', 'VERIFIED', 'REJECTED')),
    -- What the supervisor checked (e.g. "National ID card + birth certificate"), never a document number.
    documents_checked VARCHAR(200),
    decided_by        INTEGER      REFERENCES users(id) ON DELETE SET NULL,
    decided_at        TIMESTAMPTZ,
    rejection_reason  VARCHAR(300),
    requested_at      TIMESTAMPTZ  NOT NULL DEFAULT NOW(),
    UNIQUE (user_id, resident_id)
);

-- Messages to families. Each one is delivered in the portal and, when the guardian
-- has an email or phone, logged as an email or SMS (simulated until a provider is set).
-- read_at is the guardian's acknowledgement (FR-19 "acknowledgement log").
CREATE TABLE IF NOT EXISTS family_notifications (
    id           SERIAL PRIMARY KEY,
    user_id      INTEGER      NOT NULL REFERENCES users(id) ON DELETE CASCADE,
    resident_id  INTEGER      REFERENCES residents(id) ON DELETE CASCADE,
    kind         VARCHAR(20)  NOT NULL DEFAULT 'MESSAGE' CHECK (kind IN ('ACCESS', 'MESSAGE', 'PROGRESS', 'VISIT')),
    title        VARCHAR(150) NOT NULL,
    body         TEXT         NOT NULL,
    sent_by      INTEGER      REFERENCES users(id) ON DELETE SET NULL,
    created_at   TIMESTAMPTZ  NOT NULL DEFAULT NOW(),
    read_at      TIMESTAMPTZ
);

CREATE TABLE IF NOT EXISTS notification_deliveries (
    id               SERIAL PRIMARY KEY,
    notification_id  INTEGER      NOT NULL REFERENCES family_notifications(id) ON DELETE CASCADE,
    channel          VARCHAR(10)  NOT NULL CHECK (channel IN ('PORTAL', 'EMAIL', 'SMS')),
    destination      VARCHAR(255),
    status           VARCHAR(10)  NOT NULL CHECK (status IN ('DELIVERED', 'SIMULATED', 'FAILED')),
    created_at       TIMESTAMPTZ  NOT NULL DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS family_notifications_user_idx ON family_notifications (user_id, created_at DESC);
