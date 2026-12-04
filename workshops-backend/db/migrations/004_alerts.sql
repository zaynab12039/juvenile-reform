-- Emergency alerts (FR-15, FR-16, FR-17, US-13 to US-16).
-- An alert is raised from the web by any staff member, or by an IoT device
-- (panic button, smoke or temperature sensor). It goes OPEN -> ACKNOWLEDGED -> CLOSED.
-- escalation_level: 0 = infirmary and supervisor, 1 = escalated after 2 minutes,
-- 2 = backup (administrator) after 4 minutes. Only an OPEN alert escalates.

CREATE TABLE IF NOT EXISTS alerts (
    id                SERIAL PRIMARY KEY,
    type              VARCHAR(20)  NOT NULL
                      CHECK (type IN ('MEDICAL', 'FIGHT', 'SELF_HARM', 'ESCAPE', 'FIRE', 'SMOKE', 'TEMPERATURE', 'PANIC', 'OTHER')),
    severity          VARCHAR(10)  NOT NULL CHECK (severity IN ('LOW', 'MEDIUM', 'HIGH', 'CRITICAL')),
    location          VARCHAR(150) NOT NULL,
    resident_id       INTEGER      REFERENCES residents(id) ON DELETE SET NULL,
    description       TEXT,
    source            VARCHAR(10)  NOT NULL DEFAULT 'WEB' CHECK (source IN ('WEB', 'DEVICE')),
    device_id         INTEGER      REFERENCES iot_devices(id) ON DELETE SET NULL,
    status            VARCHAR(15)  NOT NULL DEFAULT 'OPEN' CHECK (status IN ('OPEN', 'ACKNOWLEDGED', 'CLOSED')),
    escalation_level  SMALLINT     NOT NULL DEFAULT 0,
    escalated_at      TIMESTAMPTZ,
    raised_by         INTEGER      REFERENCES users(id) ON DELETE SET NULL,
    raised_at         TIMESTAMPTZ  NOT NULL DEFAULT NOW(),
    acknowledged_by   INTEGER      REFERENCES users(id) ON DELETE SET NULL,
    acknowledged_at   TIMESTAMPTZ,
    closed_by         INTEGER      REFERENCES users(id) ON DELETE SET NULL,
    closed_at         TIMESTAMPTZ,
    close_notes       TEXT
);

CREATE INDEX IF NOT EXISTS alerts_status_idx ON alerts (status, raised_at DESC);

-- IoT devices: what kind of device, where it is, and its key.
-- Only the sha256 hash of the key is stored; the key itself is shown once
-- by `npm run device:key -- <reader_code>` and flashed on the ESP32.
ALTER TABLE iot_devices ADD COLUMN IF NOT EXISTS device_type  VARCHAR(20)  NOT NULL DEFAULT 'RFID_READER';
ALTER TABLE iot_devices ADD COLUMN IF NOT EXISTS location     VARCHAR(150);
ALTER TABLE iot_devices ADD COLUMN IF NOT EXISTS api_key_hash CHAR(64);
ALTER TABLE iot_devices ADD COLUMN IF NOT EXISTS last_seen_at TIMESTAMPTZ;

INSERT INTO iot_devices (reader_code, device_name, device_type, location) VALUES
    ('PANIC-01', 'Panic button, dormitory corridor', 'PANIC_BUTTON', 'Dormitory A corridor'),
    ('ENV-01',   'Smoke and temperature sensor, kitchen', 'ENV_SENSOR', 'Kitchen')
ON CONFLICT (reader_code) DO NOTHING;
