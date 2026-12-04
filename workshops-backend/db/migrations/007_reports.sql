-- Monthly progress reports (FR-23, US-20).
-- The PDF is kept as generated, with its sha256, so a printed copy given to the judge
-- can be checked against the original later. Medical information is never included.

CREATE TABLE IF NOT EXISTS resident_reports (
    id            SERIAL PRIMARY KEY,
    reference     VARCHAR(30)  NOT NULL UNIQUE,
    resident_id   INTEGER      NOT NULL REFERENCES residents(id) ON DELETE CASCADE,
    period_from   DATE         NOT NULL,
    period_to     DATE         NOT NULL CHECK (period_to >= period_from),
    sections      TEXT[]       NOT NULL,
    generated_by  INTEGER      REFERENCES users(id) ON DELETE SET NULL,
    generated_at  TIMESTAMPTZ  NOT NULL DEFAULT NOW(),
    pdf           BYTEA        NOT NULL,
    sha256        CHAR(64)     NOT NULL
);

CREATE INDEX IF NOT EXISTS resident_reports_generated_idx ON resident_reports (generated_at DESC);
