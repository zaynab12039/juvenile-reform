-- Incident follow-up (FR-22): notes from staff and every status change, kept with the incident.
-- An incident is separate from points: reporting one never deducts points.

CREATE TABLE IF NOT EXISTS incident_notes (
    id          SERIAL PRIMARY KEY,
    incident_id INTEGER     NOT NULL REFERENCES incidents(id) ON DELETE CASCADE,
    author_id   INTEGER     REFERENCES users(id) ON DELETE SET NULL,
    kind        VARCHAR(10) NOT NULL DEFAULT 'NOTE' CHECK (kind IN ('NOTE', 'STATUS')),
    -- For a STATUS note: the new status (UNDER_REVIEW or CLOSED).
    status      VARCHAR(20) CHECK (status IN ('OPEN', 'UNDER_REVIEW', 'CLOSED')),
    body        TEXT        NOT NULL CHECK (length(body) BETWEEN 1 AND 2000),
    created_at  TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS incident_notes_incident_idx ON incident_notes (incident_id, created_at);
CREATE INDEX IF NOT EXISTS incidents_status_idx ON incidents (status, created_at DESC);
