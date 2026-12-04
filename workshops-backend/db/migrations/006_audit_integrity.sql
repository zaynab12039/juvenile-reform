-- Tamper-proof audit log (FR-25, US-22).
-- 1. Append-only: UPDATE, DELETE and TRUNCATE are refused on audit_logs and points_audit_logs.
--    The one UPDATE allowed is the database itself setting user_id to NULL when a user is deleted.
-- 2. Hash chain: every row stores the hash of the row before it. Changing or removing a row
--    (for example by someone who disabled the triggers) breaks the chain, and
--    audit_logs_verify() reports the first broken row.
-- `actor` keeps the user's email at the time, so the history stays readable after a user is deleted.

ALTER TABLE audit_logs ADD COLUMN IF NOT EXISTS actor     VARCHAR(255);
ALTER TABLE audit_logs ADD COLUMN IF NOT EXISTS seq       BIGINT;
ALTER TABLE audit_logs ADD COLUMN IF NOT EXISTS prev_hash CHAR(64);
ALTER TABLE audit_logs ADD COLUMN IF NOT EXISTS row_hash  CHAR(64);

CREATE OR REPLACE FUNCTION audit_row_hash(prev CHAR(64), r audit_logs) RETURNS CHAR(64)
LANGUAGE sql IMMUTABLE AS $$
    SELECT encode(sha256(convert_to(concat_ws('|',
        prev, r.seq, r.actor, r.role, r.action, r.entity_type, r.entity_id,
        r.details::text, r.ip, to_char(r.created_at, 'YYYY-MM-DD"T"HH24:MI:SS.US')
    ), 'UTF8')), 'hex')
$$;

-- Existing rows: fill actor, then chain them in id order.
UPDATE audit_logs a SET actor = u.email FROM users u WHERE u.id = a.user_id AND a.actor IS NULL;
DO $$
DECLARE
    r audit_logs;
    prev CHAR(64) := repeat('0', 64);
    n BIGINT := 0;
BEGIN
    FOR r IN SELECT * FROM audit_logs ORDER BY id LOOP
        n := n + 1;
        r.seq := n;
        UPDATE audit_logs SET seq = n, prev_hash = prev, row_hash = audit_row_hash(prev, r) WHERE id = r.id;
        prev := audit_row_hash(prev, r);
    END LOOP;
END $$;

CREATE UNIQUE INDEX IF NOT EXISTS audit_logs_seq_idx ON audit_logs (seq);

-- New rows: one at a time (advisory lock), numbered and chained to the last one.
CREATE OR REPLACE FUNCTION audit_logs_chain() RETURNS trigger LANGUAGE plpgsql AS $$
DECLARE
    last audit_logs;
BEGIN
    PERFORM pg_advisory_xact_lock(hashtext('audit_logs_chain'));
    SELECT * INTO last FROM audit_logs ORDER BY seq DESC LIMIT 1;
    IF NEW.actor IS NULL AND NEW.user_id IS NOT NULL THEN
        SELECT email INTO NEW.actor FROM users WHERE id = NEW.user_id;
    END IF;
    NEW.seq := COALESCE(last.seq, 0) + 1;
    NEW.prev_hash := COALESCE(last.row_hash, repeat('0', 64));
    NEW.row_hash := audit_row_hash(NEW.prev_hash, NEW);
    RETURN NEW;
END $$;

DROP TRIGGER IF EXISTS audit_logs_chain ON audit_logs;
CREATE TRIGGER audit_logs_chain BEFORE INSERT ON audit_logs
    FOR EACH ROW EXECUTE FUNCTION audit_logs_chain();

CREATE OR REPLACE FUNCTION audit_append_only() RETURNS trigger LANGUAGE plpgsql AS $$
DECLARE
    expected RECORD;
BEGIN
    IF TG_OP = 'UPDATE' AND OLD.user_id IS NOT NULL AND NEW.user_id IS NULL THEN
        -- Allowed only if nothing else changes (ON DELETE SET NULL when a user is removed).
        expected := OLD;
        expected.user_id := NULL;
        IF NEW IS NOT DISTINCT FROM expected THEN
            RETURN NEW;
        END IF;
    END IF;
    RAISE EXCEPTION '% is append-only: % is not allowed', TG_TABLE_NAME, TG_OP;
END $$;

CREATE OR REPLACE FUNCTION audit_no_truncate() RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN
    RAISE EXCEPTION '% is append-only: TRUNCATE is not allowed', TG_TABLE_NAME;
END $$;

DROP TRIGGER IF EXISTS audit_logs_append_only ON audit_logs;
CREATE TRIGGER audit_logs_append_only BEFORE UPDATE OR DELETE ON audit_logs
    FOR EACH ROW EXECUTE FUNCTION audit_append_only();
DROP TRIGGER IF EXISTS audit_logs_no_truncate ON audit_logs;
CREATE TRIGGER audit_logs_no_truncate BEFORE TRUNCATE ON audit_logs
    FOR EACH STATEMENT EXECUTE FUNCTION audit_no_truncate();

DROP TRIGGER IF EXISTS points_audit_logs_append_only ON points_audit_logs;
CREATE TRIGGER points_audit_logs_append_only BEFORE UPDATE OR DELETE ON points_audit_logs
    FOR EACH ROW EXECUTE FUNCTION audit_append_only();
DROP TRIGGER IF EXISTS points_audit_logs_no_truncate ON points_audit_logs;
CREATE TRIGGER points_audit_logs_no_truncate BEFORE TRUNCATE ON points_audit_logs
    FOR EACH STATEMENT EXECUTE FUNCTION audit_no_truncate();

-- Walks the chain. Returns the number of rows checked and the first broken seq (NULL if intact).
CREATE OR REPLACE FUNCTION audit_logs_verify(OUT checked BIGINT, OUT broken_seq BIGINT)
LANGUAGE plpgsql STABLE AS $$
DECLARE
    r audit_logs;
    prev CHAR(64) := repeat('0', 64);
    expected_seq BIGINT := 0;
BEGIN
    checked := 0;
    broken_seq := NULL;
    FOR r IN SELECT * FROM audit_logs ORDER BY seq LOOP
        expected_seq := expected_seq + 1;
        checked := checked + 1;
        IF r.seq <> expected_seq OR r.prev_hash <> prev OR r.row_hash <> audit_row_hash(prev, r) THEN
            broken_seq := expected_seq;
            RETURN;
        END IF;
        prev := r.row_hash;
    END LOOP;
END $$;
