-- Points become a ledger: each balance equals the sum of its APPROVED transactions.
--  * point_transactions.attendance_id links an automatic workshop award to the attendance it rewards
--    (unique: one award per resident per session, even if a request is repeated).
--  * points_recompute_balances() rebuilds every balance and level from the transactions.
--  * Balances that came from the team backup without history get an "Opening balance" line,
--    so nothing changes for the residents but the history now explains the balance.

ALTER TABLE point_transactions ADD COLUMN IF NOT EXISTS attendance_id INTEGER
    REFERENCES attendance(id) ON DELETE SET NULL;
CREATE UNIQUE INDEX IF NOT EXISTS point_transactions_attendance_uidx
    ON point_transactions (attendance_id) WHERE attendance_id IS NOT NULL;

-- Same signs as signedAmount() in routes/points.js.
CREATE OR REPLACE FUNCTION points_ledger_sum(rid INTEGER) RETURNS INTEGER AS $$
    SELECT COALESCE(SUM(CASE
        WHEN type = 'AWARD' THEN amount
        WHEN type IN ('DEDUCTION', 'REDEMPTION') THEN -amount
        WHEN type = 'ADJUSTMENT' AND reason ~* '^\s*\[(DEBIT|DEDUCT|REMOVE)\]' THEN -amount
        ELSE amount END), 0)::INTEGER
    FROM point_transactions WHERE resident_id = rid AND status = 'APPROVED';
$$ LANGUAGE sql STABLE;

CREATE OR REPLACE FUNCTION points_recompute_balances() RETURNS VOID AS $$
    WITH b AS (
        SELECT r.id, points_ledger_sum(r.id) AS balance FROM residents r
    ), l AS (
        SELECT b.id, b.balance,
               (SELECT lv.id FROM levels lv WHERE lv.min_points <= b.balance ORDER BY lv.min_points DESC LIMIT 1) AS level_id,
               (SELECT lv.name FROM levels lv WHERE lv.min_points <= b.balance ORDER BY lv.min_points DESC LIMIT 1) AS level_name,
               (SELECT MIN(lv.min_points) FROM levels lv WHERE lv.min_points > b.balance) AS next_at
        FROM b
    ), saved AS (
        INSERT INTO resident_points (resident_id, balance, level_id, updated_at)
        SELECT id, balance, level_id, NOW() FROM l
        ON CONFLICT (resident_id) DO UPDATE
        SET balance = EXCLUDED.balance, level_id = EXCLUDED.level_id, updated_at = NOW()
        WHERE resident_points.balance IS DISTINCT FROM EXCLUDED.balance
           OR resident_points.level_id IS DISTINCT FROM EXCLUDED.level_id
    )
    UPDATE residents r SET points = l.balance, level = l.level_name, next_level_at = l.next_at
    FROM l WHERE l.id = r.id;
$$ LANGUAGE sql;

-- Opening balances for points that existed before the history (team backup).
INSERT INTO point_transactions (resident_id, type, amount, reason, status, created_by_role, decided_at, created_at)
SELECT r.id, 'ADJUSTMENT', ABS(d.diff),
       CASE WHEN d.diff > 0 THEN 'Opening balance (points earned before the platform)'
            ELSE '[DEBIT] Opening balance correction' END,
       'APPROVED', 'system', LOCALTIMESTAMP, '2026-11-01 00:00:00'
FROM residents r
LEFT JOIN resident_points rp ON rp.resident_id = r.id
CROSS JOIN LATERAL (SELECT COALESCE(rp.balance, r.points, 0) - points_ledger_sum(r.id) AS diff) d
WHERE d.diff <> 0;

SELECT points_recompute_balances();
