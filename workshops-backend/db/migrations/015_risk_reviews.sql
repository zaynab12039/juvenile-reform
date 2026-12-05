-- AI early warning: the model only suggests, a person decides.
-- Each row records that a staff member looked at a resident's risk score, with a short note.
CREATE TABLE IF NOT EXISTS risk_reviews (
    id           SERIAL PRIMARY KEY,
    resident_id  INTEGER     NOT NULL REFERENCES residents(id) ON DELETE CASCADE,
    reviewed_by  INTEGER     REFERENCES users(id) ON DELETE SET NULL,
    score        INTEGER     NOT NULL CHECK (score BETWEEN 0 AND 100),
    level        VARCHAR(10) NOT NULL CHECK (level IN ('LOW', 'WATCH', 'HIGH')),
    decision     VARCHAR(20) NOT NULL CHECK (decision IN ('NO_ACTION', 'FOLLOW_UP', 'REFERRED')),
    note         TEXT,
    created_at   TIMESTAMP   NOT NULL DEFAULT CURRENT_TIMESTAMP
);
CREATE INDEX IF NOT EXISTS risk_reviews_resident_idx ON risk_reviews (resident_id, created_at DESC);
