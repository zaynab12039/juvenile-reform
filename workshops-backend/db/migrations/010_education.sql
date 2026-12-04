-- Education (FR-12, US-11): classes, attendance, grades out of 20 and literacy level.
-- A teacher (EDUCATOR) records for the classes they teach; the supervisor and the administrator
-- create classes and choose who is enrolled.

CREATE TABLE IF NOT EXISTS classes (
    id         SERIAL PRIMARY KEY,
    name       VARCHAR(100) NOT NULL UNIQUE,
    level      VARCHAR(50),
    schedule   VARCHAR(100),
    teacher_id INTEGER REFERENCES users(id) ON DELETE SET NULL,
    active     BOOLEAN     NOT NULL DEFAULT TRUE,
    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE TABLE IF NOT EXISTS class_enrollments (
    class_id    INTEGER NOT NULL REFERENCES classes(id) ON DELETE CASCADE,
    resident_id INTEGER NOT NULL REFERENCES residents(id) ON DELETE CASCADE,
    enrolled_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    PRIMARY KEY (class_id, resident_id)
);

-- One session per class and day; attendance is one row per enrolled resident.
CREATE TABLE IF NOT EXISTS class_sessions (
    id           SERIAL PRIMARY KEY,
    class_id     INTEGER NOT NULL REFERENCES classes(id) ON DELETE CASCADE,
    session_date DATE    NOT NULL,
    UNIQUE (class_id, session_date)
);

CREATE TABLE IF NOT EXISTS class_attendance (
    session_id  INTEGER NOT NULL REFERENCES class_sessions(id) ON DELETE CASCADE,
    resident_id INTEGER NOT NULL REFERENCES residents(id) ON DELETE CASCADE,
    present     BOOLEAN NOT NULL,
    marked_by   INTEGER REFERENCES users(id) ON DELETE SET NULL,
    marked_at   TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    PRIMARY KEY (session_id, resident_id)
);

CREATE TABLE IF NOT EXISTS class_results (
    id          SERIAL PRIMARY KEY,
    class_id    INTEGER      NOT NULL REFERENCES classes(id) ON DELETE CASCADE,
    resident_id INTEGER      NOT NULL REFERENCES residents(id) ON DELETE CASCADE,
    assessment  VARCHAR(120) NOT NULL,
    score       NUMERIC(4,1) NOT NULL CHECK (score >= 0 AND score <= 20),
    comment     VARCHAR(500),
    assessed_on DATE         NOT NULL DEFAULT CURRENT_DATE,
    recorded_by INTEGER REFERENCES users(id) ON DELETE SET NULL,
    created_at  TIMESTAMPTZ  NOT NULL DEFAULT NOW()
);
CREATE INDEX IF NOT EXISTS class_results_class_idx ON class_results (class_id, assessed_on DESC);
CREATE INDEX IF NOT EXISTS class_results_resident_idx ON class_results (resident_id, assessed_on DESC);

-- Literacy level history; the latest row is the current level.
CREATE TABLE IF NOT EXISTS literacy_assessments (
    id          SERIAL PRIMARY KEY,
    resident_id INTEGER     NOT NULL REFERENCES residents(id) ON DELETE CASCADE,
    level       VARCHAR(20) NOT NULL CHECK (level IN ('NON_READER', 'BEGINNER', 'BASIC', 'INDEPENDENT')),
    note        VARCHAR(500),
    assessed_by INTEGER REFERENCES users(id) ON DELETE SET NULL,
    assessed_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);
CREATE INDEX IF NOT EXISTS literacy_resident_idx ON literacy_assessments (resident_id, assessed_at DESC);

CREATE TABLE IF NOT EXISTS class_activities (
    id            SERIAL PRIMARY KEY,
    class_id      INTEGER      NOT NULL REFERENCES classes(id) ON DELETE CASCADE,
    title         VARCHAR(150) NOT NULL,
    note          VARCHAR(1000),
    activity_date DATE         NOT NULL DEFAULT CURRENT_DATE,
    created_by    INTEGER REFERENCES users(id) ON DELETE SET NULL,
    created_at    TIMESTAMPTZ  NOT NULL DEFAULT NOW()
);

-- Demo classes, taught by the demo educator when that account exists.
INSERT INTO classes (name, level, schedule, teacher_id)
SELECT c.name, c.level, c.schedule, (SELECT id FROM users WHERE email = 'educator@renova.demo')
FROM (VALUES
    ('Reading and writing', 'Level 1', 'Mon–Thu · 08:30 – 10:00'),
    ('Mathematics', 'Level 2', 'Mon, Wed · 10:30 – 12:00'),
    ('French', 'Level 1', 'Tue, Thu · 10:30 – 12:00'),
    ('Civic education', 'All levels', 'Fri · 08:30 – 10:00')
) AS c(name, level, schedule)
ON CONFLICT (name) DO NOTHING;

-- Residents of the Education department in every class; everybody in civic education.
INSERT INTO class_enrollments (class_id, resident_id)
SELECT c.id, r.id FROM classes c JOIN residents r
  ON (c.name = 'Civic education' OR r.department = 'Education')
ON CONFLICT DO NOTHING;
