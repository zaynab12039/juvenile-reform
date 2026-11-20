-- Tables used by workshops-backend/routes/points.js (feature/points branch)
-- and by the dashboard. Columns follow that route's SQL exactly.
-- CREATE ... IF NOT EXISTS: a database that already has them is left unchanged.

CREATE TABLE IF NOT EXISTS levels (
    id          SERIAL PRIMARY KEY,
    name        VARCHAR(30) NOT NULL UNIQUE,
    min_points  INTEGER     NOT NULL UNIQUE CHECK (min_points >= 0)
);

CREATE TABLE IF NOT EXISTS resident_points (
    resident_id  INTEGER PRIMARY KEY REFERENCES residents(id) ON DELETE CASCADE,
    balance      INTEGER NOT NULL DEFAULT 0 CHECK (balance >= 0),
    level_id     INTEGER REFERENCES levels(id),
    updated_at   TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP
);

CREATE TABLE IF NOT EXISTS point_rules (
    id              SERIAL PRIMARY KEY,
    code            VARCHAR(50)  NOT NULL UNIQUE,
    label           VARCHAR(150) NOT NULL,
    type            VARCHAR(20)  NOT NULL CHECK (type IN ('AWARD', 'DEDUCTION')),
    default_amount  INTEGER      NOT NULL CHECK (default_amount > 0),
    max_amount      INTEGER      NOT NULL CHECK (max_amount >= default_amount),
    allowed_roles   TEXT[]       NOT NULL DEFAULT '{}',
    active          BOOLEAN      NOT NULL DEFAULT TRUE
);

CREATE TABLE IF NOT EXISTS rewards (
    id           SERIAL PRIMARY KEY,
    name         VARCHAR(150) NOT NULL,
    description  TEXT,
    cost_points  INTEGER      NOT NULL CHECK (cost_points > 0),
    stock        INTEGER      CHECK (stock IS NULL OR stock >= 0),
    active       BOOLEAN      NOT NULL DEFAULT TRUE,
    created_by   INTEGER      REFERENCES users(id) ON DELETE SET NULL,
    created_at   TIMESTAMP    NOT NULL DEFAULT CURRENT_TIMESTAMP,
    updated_at   TIMESTAMP    NOT NULL DEFAULT CURRENT_TIMESTAMP
);

-- Incidents are separate from points (FR-22); a deduction may point to one.
CREATE TABLE IF NOT EXISTS incidents (
    id           SERIAL PRIMARY KEY,
    resident_id  INTEGER      NOT NULL REFERENCES residents(id) ON DELETE CASCADE,
    title        VARCHAR(200) NOT NULL,
    description  TEXT,
    location     VARCHAR(100),
    severity     VARCHAR(10)  NOT NULL DEFAULT 'LOW' CHECK (severity IN ('LOW', 'MEDIUM', 'HIGH')),
    status       VARCHAR(20)  NOT NULL DEFAULT 'OPEN' CHECK (status IN ('OPEN', 'UNDER_REVIEW', 'CLOSED')),
    reported_by  INTEGER      REFERENCES users(id) ON DELETE SET NULL,
    reviewed_by  INTEGER      REFERENCES users(id) ON DELETE SET NULL,
    reviewed_at  TIMESTAMP,
    created_at   TIMESTAMP    NOT NULL DEFAULT CURRENT_TIMESTAMP
);

-- amount is always positive; `type` gives the direction.
CREATE TABLE IF NOT EXISTS point_transactions (
    id                SERIAL PRIMARY KEY,
    resident_id       INTEGER     NOT NULL REFERENCES residents(id) ON DELETE CASCADE,
    rule_id           INTEGER     REFERENCES point_rules(id),
    incident_id       INTEGER     REFERENCES incidents(id) ON DELETE SET NULL,
    reward_id         INTEGER     REFERENCES rewards(id),
    type              VARCHAR(20) NOT NULL CHECK (type IN ('AWARD', 'DEDUCTION', 'REDEMPTION', 'ADJUSTMENT')),
    amount            INTEGER     NOT NULL CHECK (amount > 0),
    reason            TEXT        NOT NULL,
    status            VARCHAR(20) NOT NULL DEFAULT 'PENDING' CHECK (status IN ('PENDING', 'APPROVED', 'REJECTED')),
    created_by        INTEGER     REFERENCES users(id) ON DELETE SET NULL,
    created_by_role   VARCHAR(30),
    approved_by       INTEGER     REFERENCES users(id) ON DELETE SET NULL,
    decided_at        TIMESTAMP,
    decision_comment  TEXT,
    created_at        TIMESTAMP   NOT NULL DEFAULT CURRENT_TIMESTAMP
);
CREATE INDEX IF NOT EXISTS point_transactions_status_idx  ON point_transactions(status, created_at);
CREATE INDEX IF NOT EXISTS point_transactions_created_idx ON point_transactions(created_at DESC);

CREATE TABLE IF NOT EXISTS points_audit_logs (
    id           SERIAL PRIMARY KEY,
    user_id      INTEGER REFERENCES users(id) ON DELETE SET NULL,
    role         VARCHAR(30),
    action       VARCHAR(60) NOT NULL,
    entity_type  VARCHAR(60),
    entity_id    INTEGER,
    old_value    JSONB,
    new_value    JSONB,
    ip           VARCHAR(64),
    created_at   TIMESTAMP   NOT NULL DEFAULT CURRENT_TIMESTAMP
);

-- Levels from the cahier des charges (Bronze, Silver, Gold), with the
-- thresholds already used in the residents data (200 and 300 points).
INSERT INTO levels (name, min_points) VALUES
    ('Bronze', 0), ('Silver', 200), ('Gold', 300)
ON CONFLICT DO NOTHING;
