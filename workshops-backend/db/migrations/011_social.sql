-- Social follow-up: one case per resident, the rehabilitation plan (3 to 5 goals reviewed
-- monthly) and confidential follow-up notes. A social worker sees only the cases assigned to them;
-- the supervisor sees every case and assigns them. Every read of a case is in the audit log.

CREATE TABLE IF NOT EXISTS social_cases (
    resident_id      INTEGER PRIMARY KEY REFERENCES residents(id) ON DELETE CASCADE,
    social_worker_id INTEGER REFERENCES users(id) ON DELETE SET NULL,
    family_contact   VARCHAR(200),
    next_meeting     DATE,
    updated_at       TIMESTAMPTZ NOT NULL DEFAULT NOW()
);
CREATE INDEX IF NOT EXISTS social_cases_worker_idx ON social_cases (social_worker_id);

CREATE TABLE IF NOT EXISTS social_goals (
    id               SERIAL PRIMARY KEY,
    resident_id      INTEGER      NOT NULL REFERENCES residents(id) ON DELETE CASCADE,
    category         VARCHAR(20)  NOT NULL CHECK (category IN ('EDUCATION', 'BEHAVIOR', 'SKILLS', 'FAMILY', 'HEALTH')),
    title            VARCHAR(200) NOT NULL,
    target_date      DATE,
    status           VARCHAR(20)  NOT NULL DEFAULT 'IN_PROGRESS' CHECK (status IN ('IN_PROGRESS', 'ACHIEVED', 'DROPPED')),
    last_review_note VARCHAR(500),
    last_reviewed_at TIMESTAMPTZ,
    created_by       INTEGER REFERENCES users(id) ON DELETE SET NULL,
    created_at       TIMESTAMPTZ  NOT NULL DEFAULT NOW()
);
CREATE INDEX IF NOT EXISTS social_goals_resident_idx ON social_goals (resident_id);

CREATE TABLE IF NOT EXISTS social_notes (
    id          SERIAL PRIMARY KEY,
    resident_id INTEGER     NOT NULL REFERENCES residents(id) ON DELETE CASCADE,
    type        VARCHAR(20) NOT NULL CHECK (type IN ('MEETING', 'FAMILY', 'COORDINATION', 'PLAN', 'WELLBEING')),
    body        TEXT        NOT NULL CHECK (length(body) BETWEEN 1 AND 4000),
    author_id   INTEGER REFERENCES users(id) ON DELETE SET NULL,
    created_at  TIMESTAMPTZ NOT NULL DEFAULT NOW()
);
CREATE INDEX IF NOT EXISTS social_notes_resident_idx ON social_notes (resident_id, created_at DESC);

-- A case for every resident; the demo social worker takes the residents already noted as theirs.
INSERT INTO social_cases (resident_id, social_worker_id)
SELECT r.id, (SELECT u.id FROM users u WHERE u.role = 'SOCIAL_WORKER' AND u.active AND u.name = r.social_worker LIMIT 1)
FROM residents r
ON CONFLICT (resident_id) DO NOTHING;
