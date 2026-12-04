-- Exit time of each resident in a workshop session, next to the entry time (attendance.marked_at).
-- The time spent in the workshop is what the points for workshop effort are based on.
--   RFID         a later badge scan on the workshop reader (first scan = entry, last scan = exit)
--   MANUAL       entered by staff
--   SESSION_END  set when the session is closed, for residents still inside
ALTER TABLE attendance ADD COLUMN IF NOT EXISTS left_at TIMESTAMP;
ALTER TABLE attendance ADD COLUMN IF NOT EXISTS exit_method VARCHAR(20);

DO $$
BEGIN
    IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'attendance_exit_check') THEN
        ALTER TABLE attendance ADD CONSTRAINT attendance_exit_check CHECK (
            (left_at IS NULL AND exit_method IS NULL)
            OR (present AND left_at IS NOT NULL AND left_at >= marked_at
                AND exit_method IN ('RFID', 'MANUAL', 'SESSION_END'))
        );
    END IF;
END $$;

-- Sessions already closed: residents present until the planned end of the session.
UPDATE attendance a
SET left_at = GREATEST(a.marked_at, s.session_date + s.end_time), exit_method = 'SESSION_END'
FROM workshop_sessions s
WHERE s.id = a.session_id AND s.status = 'CLOSED' AND s.end_time IS NOT NULL
  AND a.present AND a.left_at IS NULL;
