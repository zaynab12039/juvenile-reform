// GET /api/dashboard/summary: everything the supervisor dashboard shows (FR-24).
// Admin and supervisor only, like the Dashboard entry in src/config/navigation.js.
const express = require('express');
const pool = require('../db');
const { requireAuth, requireRole } = require('../middleware/auth');

const router = express.Router();

const ROLE_LABELS = {
    ADMIN: 'Admin',
    SUPERVISOR: 'Supervisor',
    MEDICAL: 'Medical',
    EDUCATOR: 'Educator',
    TRAINER: 'Trainer',
    SOCIAL_WORKER: 'Social worker',
    SUPERVISION: 'Supervision'
};

// Points tables may use the role names of routes/points.js; map them back.
const POINTS_ROLE_LABELS = {
    system_admin: 'Admin',
    center_manager: 'Supervisor',
    education_staff: 'Educator',
    workshop_trainer: 'Trainer',
    social_worker: 'Social worker',
    supervision_staff: 'Supervision',
    medical_staff: 'Medical'
};

const staffLabel = (name, role) => {
    const label = ROLE_LABELS[role] || POINTS_ROLE_LABELS[role] || role;
    if (name && label) return `${name} (${label})`;
    return name || label || 'System';
};

async function kpis(db) {
    const residents = await db.query(`
        SELECT COUNT(*) FILTER (WHERE status = 'Active')::INTEGER AS active
        FROM residents`);

    // Present today = scanned in by RFID or marked present in a workshop session.
    const present = await db.query(`
        SELECT COUNT(DISTINCT resident_id)::INTEGER AS present FROM (
            SELECT resident_id FROM access_logs
            WHERE access_result = 'GRANTED' AND resident_id IS NOT NULL
              AND scanned_at >= CURRENT_DATE
            UNION
            SELECT resident_id FROM attendance
            WHERE present AND marked_at >= CURRENT_DATE
        ) p`);

    const points = await db.query(`
        SELECT COALESCE(SUM(amount) FILTER (WHERE type = 'AWARD'), 0)::INTEGER AS awarded,
               COUNT(*)::INTEGER AS transactions
        FROM point_transactions
        WHERE status = 'APPROVED' AND created_at >= date_trunc('week', CURRENT_DATE)`);

    const pending = await db.query(`
        SELECT COUNT(*)::INTEGER AS pending
        FROM point_transactions
        WHERE type = 'DEDUCTION' AND status = 'PENDING'`);

    const attendance = await db.query(`
        SELECT ROUND(100.0 * COUNT(*) FILTER (WHERE a.present) / NULLIF(COUNT(*), 0))::INTEGER AS rate
        FROM attendance a
        JOIN workshop_sessions s ON s.id = a.session_id
        WHERE s.session_date >= date_trunc('week', CURRENT_DATE)
          AND s.session_date <= CURRENT_DATE`);

    const { active } = residents.rows[0];
    const { awarded, transactions } = points.rows[0];
    const rate = attendance.rows[0].rate;

    return {
        residentsPresent: present.rows[0].present,
        residentsActive: active,
        pointsAwarded: awarded,
        pointsTransactions: transactions,
        pendingDeductions: pending.rows[0].pending,
        attendanceRate: rate // null when no session took place this week
    };
}

// Share of enrolled residents present per weekday (Mon–Fri) of the current week.
async function attendanceByDay(db) {
    const result = await db.query(`
        SELECT d::DATE AS day,
               ROUND(100.0 * COUNT(a.id) FILTER (WHERE a.present) / NULLIF(COUNT(a.id), 0))::INTEGER AS rate
        FROM generate_series(date_trunc('week', CURRENT_DATE),
                             date_trunc('week', CURRENT_DATE) + INTERVAL '4 days',
                             INTERVAL '1 day') d
        LEFT JOIN workshop_sessions s ON s.session_date = d::DATE
        LEFT JOIN attendance a ON a.session_id = s.id
        GROUP BY d
        ORDER BY d`);
    const names = ['Mon', 'Tue', 'Wed', 'Thu', 'Fri'];
    return result.rows.map((row, i) => ({ day: names[i], date: row.day, value: row.rate }));
}

async function actions(db) {
    const deductions = await db.query(`
        SELECT t.id, t.amount, t.reason, t.created_at,
               r.file_number, u.name AS staff_name, COALESCE(u.role, t.created_by_role) AS staff_role
        FROM point_transactions t
        JOIN residents r ON r.id = t.resident_id
        LEFT JOIN users u ON u.id = t.created_by
        WHERE t.type = 'DEDUCTION' AND t.status = 'PENDING'
        ORDER BY t.created_at ASC
        LIMIT 5`);

    const incidents = await db.query(`
        SELECT i.id, i.title, i.location, i.severity, i.status, i.created_at, r.file_number
        FROM incidents i
        JOIN residents r ON r.id = i.resident_id
        WHERE i.status <> 'CLOSED'
        ORDER BY CASE i.severity WHEN 'HIGH' THEN 0 WHEN 'MEDIUM' THEN 1 ELSE 2 END, i.created_at ASC
        LIMIT 5`);

    return [
        ...deductions.rows.map((d) => ({
            id: `deduction-${d.id}`,
            kind: 'deduction',
            title: `Deduction request · −${d.amount} pts`,
            fileNumber: d.file_number,
            staff: staffLabel(d.staff_name, d.staff_role),
            reason: d.reason,
            createdAt: d.created_at,
            to: '/points',
            cta: 'Review'
        })),
        ...incidents.rows.map((i) => ({
            id: `incident-${i.id}`,
            kind: 'incident',
            title: i.status === 'UNDER_REVIEW' ? `Incident under review · ${i.title}` : `Incident needs follow-up · ${i.title}`,
            fileNumber: i.file_number,
            location: i.location,
            severity: i.severity,
            createdAt: i.created_at,
            to: `/incidents?id=${i.id}`,
            cta: 'Open'
        }))
    ];
}

// Latest actions across points, RFID, incidents and the audit log.
async function activity(db) {
    const result = await db.query(`
        SELECT * FROM (
            SELECT 'points-' || t.id AS id, t.created_at AS at,
                   u.name AS staff_name, COALESCE(u.role, t.created_by_role) AS staff_role,
                   CASE
                     WHEN t.type = 'AWARD' THEN 'Awarded +' || t.amount || COALESCE(' · ' || pr.label, '')
                     WHEN t.type = 'DEDUCTION' AND t.status = 'PENDING' THEN 'Requested deduction −' || t.amount
                     WHEN t.type = 'DEDUCTION' THEN INITCAP(t.status) || ' deduction −' || t.amount
                     WHEN t.type = 'REDEMPTION' THEN 'Redeemed ' || t.amount || ' pts' || COALESCE(' · ' || rw.name, '')
                     ELSE 'Adjusted points by ' || t.amount
                   END AS action,
                   r.file_number AS resident
            FROM point_transactions t
            JOIN residents r ON r.id = t.resident_id
            LEFT JOIN users u ON u.id = t.created_by
            LEFT JOIN point_rules pr ON pr.id = t.rule_id
            LEFT JOIN rewards rw ON rw.id = t.reward_id

            UNION ALL
            SELECT 'rfid-' || a.id, a.scanned_at,
                   'RFID reader ' || a.reader_code, NULL,
                   CASE WHEN a.access_result = 'GRANTED'
                        THEN 'Attendance recorded' || COALESCE(' · ' || w.name, '')
                        ELSE 'Access denied · ' || LOWER(REPLACE(a.reason, '_', ' '))
                   END,
                   r.file_number
            FROM access_logs a
            LEFT JOIN residents r ON r.id = a.resident_id
            LEFT JOIN workshops w ON w.reader_code = a.reader_code

            UNION ALL
            SELECT 'incident-' || i.id, i.created_at,
                   u.name, u.role,
                   'Reported incident · ' || i.title,
                   r.file_number
            FROM incidents i
            JOIN residents r ON r.id = i.resident_id
            LEFT JOIN users u ON u.id = i.reported_by

            UNION ALL
            SELECT 'audit-' || l.id, l.created_at,
                   u.name, COALESCE(u.role, l.role),
                   CASE l.action
                     WHEN 'LOGIN' THEN 'Signed in'
                     WHEN 'LOGOUT' THEN 'Signed out'
                     WHEN 'LOGIN_FAILED' THEN 'Failed sign-in'
                     WHEN 'MFA_FAILED' THEN 'Wrong verification code'
                     WHEN 'MFA_ENABLED' THEN 'Set up two-step verification'
                     ELSE INITCAP(REPLACE(l.action, '_', ' '))
                   END,
                   NULL
            FROM audit_logs l
            LEFT JOIN users u ON u.id = l.user_id
        ) feed
        ORDER BY at DESC
        LIMIT 10`);

    return result.rows.map((row) => ({
        id: row.id,
        at: row.at,
        staff: row.staff_role ? staffLabel(row.staff_name, row.staff_role) : row.staff_name,
        action: row.action,
        resident: row.resident
    }));
}

router.get('/summary', requireAuth, requireRole('ADMIN', 'SUPERVISOR'), async (req, res) => {
    try {
        const [k, a, byDay, feed] = await Promise.all([
            kpis(pool), actions(pool), attendanceByDay(pool), activity(pool)
        ]);
        res.json({ kpis: k, actions: a, attendanceByDay: byDay, activity: feed });
    } catch (error) {
        console.error('Dashboard error:', error);
        res.status(500).json({ message: 'Could not load the dashboard.' });
    }
});

module.exports = router;
