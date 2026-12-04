-- Base tables created before the migrations existed (residents, workshops, RFID).
-- Until now they came only from the team's database backup; this file lets `npm run db:migrate`
-- build a complete database from an empty one (Docker, CI, a new teammate).
-- Every statement is IF NOT EXISTS: on an existing database it changes nothing.

CREATE TABLE IF NOT EXISTS residents (
    id            SERIAL PRIMARY KEY,
    name          VARCHAR(150) NOT NULL,
    file_number   VARCHAR(50)  NOT NULL CONSTRAINT residents_file_number_key UNIQUE,
    created_at    TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
    initials      VARCHAR(10),
    department    VARCHAR(100),
    points        INTEGER DEFAULT 0,
    level         VARCHAR(30),
    next_level_at INTEGER,
    admitted_at   DATE,
    birth_date    DATE,
    educator      VARCHAR(150),
    social_worker VARCHAR(150),
    workshop      VARCHAR(100),
    status        VARCHAR(30) DEFAULT 'Active'
);

CREATE TABLE IF NOT EXISTS iot_devices (
    id          SERIAL PRIMARY KEY,
    reader_code VARCHAR(50) NOT NULL CONSTRAINT iot_devices_reader_code_key UNIQUE,
    device_name VARCHAR(100),
    status      VARCHAR(20) DEFAULT 'OFFLINE' CONSTRAINT iot_devices_status_check CHECK (status IN ('ONLINE', 'OFFLINE')),
    created_at  TIMESTAMP DEFAULT CURRENT_TIMESTAMP
);

CREATE TABLE IF NOT EXISTS workshops (
    id          SERIAL PRIMARY KEY,
    name        VARCHAR(150) NOT NULL,
    schedule    TEXT NOT NULL,
    trainer     VARCHAR(150),
    room        VARCHAR(50),
    reader_code VARCHAR(50) CONSTRAINT workshops_reader_code_fkey REFERENCES iot_devices(reader_code),
    created_at  TIMESTAMP DEFAULT CURRENT_TIMESTAMP
);

CREATE TABLE IF NOT EXISTS workshop_enrollments (
    id          SERIAL PRIMARY KEY,
    workshop_id INTEGER NOT NULL REFERENCES workshops(id) ON DELETE CASCADE,
    resident_id INTEGER NOT NULL REFERENCES residents(id) ON DELETE CASCADE,
    enrolled_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
    CONSTRAINT workshop_enrollments_workshop_id_resident_id_key UNIQUE (workshop_id, resident_id)
);

CREATE TABLE IF NOT EXISTS rfid_cards (
    id          SERIAL PRIMARY KEY,
    uid         VARCHAR(50) NOT NULL CONSTRAINT rfid_cards_uid_key UNIQUE,
    resident_id INTEGER     NOT NULL CONSTRAINT rfid_cards_resident_id_key UNIQUE
                CONSTRAINT fk_rfid_cards_resident REFERENCES residents(id) ON DELETE RESTRICT,
    status      VARCHAR(20) NOT NULL DEFAULT 'ACTIVE' CONSTRAINT rfid_cards_status_check CHECK (status IN ('ACTIVE', 'BLOCKED')),
    created_at  TIMESTAMP DEFAULT CURRENT_TIMESTAMP
);

CREATE TABLE IF NOT EXISTS access_logs (
    id            SERIAL PRIMARY KEY,
    uid           VARCHAR(50) NOT NULL,
    reader_id     INTEGER CONSTRAINT fk_access_logs_reader REFERENCES iot_devices(id) ON DELETE SET NULL,
    reader_code   VARCHAR(50) NOT NULL,
    card_id       INTEGER CONSTRAINT fk_access_logs_card REFERENCES rfid_cards(id) ON DELETE SET NULL,
    resident_id   INTEGER CONSTRAINT fk_access_logs_resident REFERENCES residents(id) ON DELETE SET NULL,
    access_result VARCHAR(20) NOT NULL CONSTRAINT access_logs_result_check CHECK (access_result IN ('GRANTED', 'DENIED')),
    reason        TEXT,
    scanned_at    TIMESTAMP DEFAULT CURRENT_TIMESTAMP
);

CREATE TABLE IF NOT EXISTS workshop_sessions (
    id           SERIAL PRIMARY KEY,
    workshop_id  INTEGER NOT NULL REFERENCES workshops(id) ON DELETE CASCADE,
    session_date DATE    NOT NULL,
    start_time   TIME,
    end_time     TIME,
    status       VARCHAR(20) DEFAULT 'OPEN' CONSTRAINT workshop_sessions_status_check CHECK (status IN ('OPEN', 'CLOSED')),
    created_at   TIMESTAMP DEFAULT CURRENT_TIMESTAMP
);

CREATE TABLE IF NOT EXISTS attendance (
    id          SERIAL PRIMARY KEY,
    session_id  INTEGER NOT NULL REFERENCES workshop_sessions(id) ON DELETE CASCADE,
    resident_id INTEGER NOT NULL REFERENCES residents(id) ON DELETE CASCADE,
    present     BOOLEAN DEFAULT FALSE,
    method      VARCHAR(20) CONSTRAINT attendance_method_check CHECK (method IN ('RFID', 'MANUAL') OR method IS NULL),
    marked_at   TIMESTAMP,
    CONSTRAINT attendance_check CHECK ((present = FALSE AND method IS NULL AND marked_at IS NULL)
                                    OR (present = TRUE AND method IS NOT NULL AND marked_at IS NOT NULL)),
    CONSTRAINT attendance_session_id_resident_id_key UNIQUE (session_id, resident_id)
);

CREATE TABLE IF NOT EXISTS skills (
    id          SERIAL PRIMARY KEY,
    workshop_id INTEGER      NOT NULL REFERENCES workshops(id) ON DELETE CASCADE,
    name        VARCHAR(150) NOT NULL,
    CONSTRAINT skills_workshop_id_name_key UNIQUE (workshop_id, name)
);

CREATE TABLE IF NOT EXISTS skill_validations (
    id           SERIAL PRIMARY KEY,
    skill_id     INTEGER NOT NULL REFERENCES skills(id) ON DELETE CASCADE,
    resident_id  INTEGER NOT NULL REFERENCES residents(id) ON DELETE CASCADE,
    validated    BOOLEAN DEFAULT TRUE,
    validated_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
    CONSTRAINT skill_validations_skill_id_resident_id_key UNIQUE (skill_id, resident_id)
);
