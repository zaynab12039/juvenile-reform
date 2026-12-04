-- Departments and staff accounts (FR-05, US-02, US-03).
-- The supervisor (or the administrator) creates the center's departments and assigns staff to them.
-- A new staff account gets an invitation link; the person chooses their own password.
-- Accounts are disabled, never deleted, so the audit history stays complete.

CREATE TABLE IF NOT EXISTS departments (
    id          SERIAL PRIMARY KEY,
    name        VARCHAR(100) NOT NULL UNIQUE,
    type        VARCHAR(20)  NOT NULL
                CHECK (type IN ('ADMINISTRATION', 'EDUCATION', 'WORKSHOP', 'INFIRMARY', 'SOCIAL', 'SUPERVISION', 'RESTAURANT')),
    description VARCHAR(255),
    manager_id  INTEGER REFERENCES users(id) ON DELETE SET NULL,
    created_at  TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

ALTER TABLE users ADD COLUMN IF NOT EXISTS department_id     INTEGER REFERENCES departments(id) ON DELETE SET NULL;
-- sha256 of the one-time invitation token; NULL once the password is chosen.
ALTER TABLE users ADD COLUMN IF NOT EXISTS invite_token_hash CHAR(64);
ALTER TABLE users ADD COLUMN IF NOT EXISTS invite_expires_at TIMESTAMPTZ;

CREATE INDEX IF NOT EXISTS users_department_idx ON users (department_id);
CREATE UNIQUE INDEX IF NOT EXISTS users_invite_idx ON users (invite_token_hash) WHERE invite_token_hash IS NOT NULL;

INSERT INTO departments (name, type, description) VALUES
    ('Administration', 'ADMINISTRATION', 'Accounts, roles and configuration'),
    ('Education', 'EDUCATION', 'Classes and educational follow-up'),
    ('Workshops', 'WORKSHOP', 'Vocational training'),
    ('Infirmary', 'INFIRMARY', 'Health care and medical records'),
    ('Social services', 'SOCIAL', 'Family contact and reintegration'),
    ('Supervision', 'SUPERVISION', 'Daily supervision and incidents')
ON CONFLICT (name) DO NOTHING;

-- Demo accounts: each one in the department that matches its role.
UPDATE users u SET department_id = d.id
FROM departments d
WHERE u.department_id IS NULL
  AND d.name = CASE u.role
        WHEN 'ADMIN' THEN 'Administration'
        WHEN 'EDUCATOR' THEN 'Education'
        WHEN 'TRAINER' THEN 'Workshops'
        WHEN 'MEDICAL' THEN 'Infirmary'
        WHEN 'SOCIAL_WORKER' THEN 'Social services'
        WHEN 'SUPERVISOR' THEN 'Supervision'
        WHEN 'SUPERVISION' THEN 'Supervision'
      END;

-- A first manager per department: its earliest active member.
UPDATE departments d SET manager_id = (
    SELECT u.id FROM users u WHERE u.department_id = d.id AND u.active
    ORDER BY (u.role = 'SUPERVISOR') DESC, u.id LIMIT 1)
WHERE d.manager_id IS NULL;
