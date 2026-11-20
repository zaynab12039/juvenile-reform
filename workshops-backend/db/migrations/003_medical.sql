-- Infirmary module (FR-13, FR-14). Medical staff only.
-- Columns ending in _enc hold AES-256-GCM ciphertext written by workshops-backend/crypto.js;
-- the database never sees allergies, notes or treatments in clear text.
-- Every read and change is written to audit_logs (entity_type 'medical_record', entity_id = resident id).

CREATE TABLE IF NOT EXISTS medical_records (
    resident_id    INTEGER PRIMARY KEY REFERENCES residents(id) ON DELETE CASCADE,
    blood_group    VARCHAR(3) CHECK (blood_group IN ('A+','A-','B+','B-','AB+','AB-','O+','O-')),
    allergies_enc  TEXT,          -- encrypted JSON array of strings
    -- Shared with the kitchen without the diagnosis (FR-14), so stored in clear.
    dietary_flag   VARCHAR(120),
    updated_by     INTEGER REFERENCES users(id) ON DELETE SET NULL,
    updated_at     TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP
);

CREATE TABLE IF NOT EXISTS medical_consultations (
    id            SERIAL PRIMARY KEY,
    resident_id   INTEGER     NOT NULL REFERENCES residents(id) ON DELETE CASCADE,
    consulted_on  DATE        NOT NULL,
    type          VARCHAR(40) NOT NULL,
    notes_enc     TEXT        NOT NULL,
    author_id     INTEGER     REFERENCES users(id) ON DELETE SET NULL,
    created_at    TIMESTAMP   NOT NULL DEFAULT CURRENT_TIMESTAMP
);
CREATE INDEX IF NOT EXISTS medical_consultations_resident_idx
    ON medical_consultations(resident_id, consulted_on DESC);

CREATE TABLE IF NOT EXISTS medical_treatments (
    id            SERIAL PRIMARY KEY,
    resident_id   INTEGER   NOT NULL REFERENCES residents(id) ON DELETE CASCADE,
    name_enc      TEXT      NOT NULL,
    dose_enc      TEXT,
    schedule_enc  TEXT,
    until         DATE,
    stopped_at    TIMESTAMP,
    created_by    INTEGER   REFERENCES users(id) ON DELETE SET NULL,
    created_at    TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP
);
CREATE INDEX IF NOT EXISTS medical_treatments_resident_idx ON medical_treatments(resident_id);

CREATE INDEX IF NOT EXISTS audit_logs_entity_idx ON audit_logs(entity_type, entity_id, created_at DESC);
