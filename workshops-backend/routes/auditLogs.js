// Audit log (FR-25, US-22): read-only, for the administrator and the supervisor.
// Merges audit_logs (sign-ins, medical, alerts, family, workshops) and points_audit_logs (points module).
//
//   GET /api/audit-logs?category=&q=&from=YYYY-MM-DD&to=YYYY-MM-DD&page=1
//   GET /api/audit-logs/verify        checks the hash chain (db/migrations/006_audit_integrity.sql)
//   GET /api/audit-logs/export.csv    same filters, up to 5,000 rows; the export itself is logged

const express = require('express');
const pool = require('../db');
const audit = require('../audit');
const { requireAuth, requireRole } = require('../middleware/auth');

const router = express.Router();
router.use(requireAuth, requireRole('ADMIN', 'SUPERVISOR'));

const PAGE_SIZE = 50;

const CATEGORIES = {
    AUTH: "action IN ('LOGIN', 'LOGIN_FAILED', 'LOGOUT', 'MFA_FAILED', 'MFA_ENABLED')",
    MEDICAL: "action LIKE 'MEDICAL%'",
    POINTS: "source = 'points'",
    ALERTS: "action LIKE 'ALERT%'",
    FAMILY: "action LIKE 'FAMILY%'",
    WORKSHOPS: "(action LIKE 'SESSION%' OR action LIKE 'SKILL%' OR action LIKE 'WORKSHOP%' OR action LIKE 'ATTENDANCE%')",
    REPORTS: "action LIKE 'REPORT%'",
    INCIDENTS: "action LIKE 'INCIDENT%'",
    EDUCATION: "action LIKE 'EDUCATION%'",
    SOCIAL: "action LIKE 'SOCIAL%'",
    STAFF: "(action LIKE 'STAFF%' OR action LIKE 'DEPARTMENT%' OR action LIKE 'RESIDENT%' OR action = 'INVITE_ACCEPTED')",
    AUDIT: "action LIKE 'AUDIT%'"
};

// One row per event from both tables, with a readable target.
const EVENTS = `
    WITH events AS (
        SELECT 'A' || a.id AS id, a.seq, 'audit' AS source, a.created_at,
               COALESCE(u.name, a.actor, 'System') AS user_name, a.actor AS user_email, a.role,
               a.action, a.entity_type, a.entity_id, a.details, a.ip
        FROM audit_logs a LEFT JOIN users u ON u.id = a.user_id
        UNION ALL
        SELECT 'P' || p.id, NULL, 'points', p.created_at,
               COALESCE(u.name, 'System'), u.email, p.role,
               p.action, p.entity_type, p.entity_id, p.new_value, p.ip
        FROM points_audit_logs p LEFT JOIN users u ON u.id = p.user_id
    ),
    labelled AS (
        SELECT e.*,
               CASE
                   WHEN e.entity_type IN ('medical_record', 'resident') THEN r.name || ' · ' || r.file_number
                   WHEN e.entity_type = 'point_transaction' THEN 'Points · ' || COALESCE(rt.name || ' · ' || rt.file_number, '#' || e.entity_id)
                   WHEN e.entity_type = 'user' THEN COALESCE(tu.email, 'User #' || e.entity_id)
                   WHEN e.entity_type = 'alert' THEN 'Alert #' || e.entity_id
                   WHEN e.entity_type = 'guardian_link' THEN 'Family request #' || e.entity_id
                   WHEN e.entity_type = 'workshop' THEN 'Workshop · ' || COALESCE(w.name, '#' || e.entity_id)
                   WHEN e.entity_type = 'workshop_session' THEN 'Workshop session #' || e.entity_id
                   WHEN e.entity_type = 'skill' THEN 'Skill · ' || COALESCE(k.name, '#' || e.entity_id)
                   WHEN e.entity_type = 'class' THEN 'Class · ' || COALESCE(cl.name, '#' || e.entity_id)
                   WHEN e.entity_type = 'incident' THEN 'Incident #' || e.entity_id || COALESCE(' · ' || ri.name, '')
                   WHEN e.entity_type = 'department' THEN 'Department · ' || COALESCE(dp.name, '#' || e.entity_id)
                   WHEN e.entity_type = 'reward' THEN 'Reward · ' || COALESCE(rw.name, '#' || e.entity_id)
                   WHEN e.entity_type IS NULL THEN NULL
                   ELSE e.entity_type || ' #' || e.entity_id
               END AS target
        FROM events e
        LEFT JOIN residents r ON e.entity_type IN ('medical_record', 'resident') AND r.id = e.entity_id
        LEFT JOIN point_transactions pt ON e.entity_type = 'point_transaction' AND pt.id = e.entity_id
        LEFT JOIN residents rt ON rt.id = pt.resident_id
        LEFT JOIN users tu ON e.entity_type = 'user' AND tu.id = e.entity_id
        LEFT JOIN workshops w ON e.entity_type = 'workshop' AND w.id = e.entity_id
        LEFT JOIN skills k ON e.entity_type = 'skill' AND k.id = e.entity_id
        LEFT JOIN rewards rw ON e.entity_type = 'reward' AND rw.id = e.entity_id
        LEFT JOIN classes cl ON e.entity_type = 'class' AND cl.id = e.entity_id
        LEFT JOIN incidents inc ON e.entity_type = 'incident' AND inc.id = e.entity_id
        LEFT JOIN residents ri ON ri.id = inc.resident_id
        LEFT JOIN departments dp ON e.entity_type = 'department' AND dp.id = e.entity_id
    )`;

const COLUMNS = `id, seq, source, to_char(created_at, 'YYYY-MM-DD HH24:MI:SS') AS time,
                 user_name AS "user", user_email AS "email", role, action, target, details, ip`;

function filters(query) {
    const where = [];
    const params = [];
    if (query.category && query.category !== 'ALL') {
        const sql = CATEGORIES[query.category];
        if (!sql) throw new Error('Unknown category.');
        where.push(sql);
    }
    const isDate = (v) => typeof v === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(v);
    if (query.from) {
        if (!isDate(query.from)) throw new Error('from must be a date.');
        params.push(query.from);
        where.push(`created_at >= $${params.length}::date`);
    }
    if (query.to) {
        if (!isDate(query.to)) throw new Error('to must be a date.');
        params.push(query.to);
        where.push(`created_at < $${params.length}::date + 1`);
    }
    if (typeof query.q === 'string' && query.q.trim()) {
        params.push(`%${query.q.trim().slice(0, 100)}%`);
        const p = `$${params.length}`;
        where.push(`(user_name ILIKE ${p} OR user_email ILIKE ${p} OR action ILIKE ${p} OR target ILIKE ${p} OR ip ILIKE ${p})`);
    }
    return { where: where.length ? `WHERE ${where.join(' AND ')}` : '', params };
}

router.get('/', async (req, res) => {
    let f;
    try {
        f = filters(req.query);
    } catch (error) {
        return res.status(400).json({ message: error.message });
    }
    const page = Math.max(1, Number.parseInt(req.query.page, 10) || 1);
    try {
        const [rows, count, stats] = await Promise.all([
            pool.query(
                `${EVENTS} SELECT ${COLUMNS} FROM labelled ${f.where}
                 ORDER BY created_at DESC, id DESC LIMIT ${PAGE_SIZE} OFFSET ${(page - 1) * PAGE_SIZE}`,
                f.params
            ),
            pool.query(`${EVENTS} SELECT COUNT(*)::int AS n FROM labelled ${f.where}`, f.params),
            pool.query(
                `SELECT COUNT(*)::int AS "eventsToday",
                        COUNT(*) FILTER (WHERE action IN ('LOGIN_FAILED', 'MFA_FAILED'))::int AS "failedSigninsToday",
                        COUNT(*) FILTER (WHERE action LIKE 'MEDICAL%')::int AS "medicalAccessToday"
                 FROM (SELECT action FROM audit_logs WHERE created_at >= CURRENT_DATE
                       UNION ALL SELECT action FROM points_audit_logs WHERE created_at >= CURRENT_DATE) t`
            )
        ]);
        return res.json({
            logs: rows.rows,
            total: count.rows[0].n,
            page,
            pageSize: PAGE_SIZE,
            stats: stats.rows[0]
        });
    } catch (error) {
        console.error('Audit log error:', error);
        return res.status(500).json({ message: 'Could not load the audit log.' });
    }
});

router.get('/verify', async (req, res) => {
    try {
        const result = await pool.query('SELECT checked, broken_seq AS "brokenSeq" FROM audit_logs_verify()');
        const { checked, brokenSeq } = result.rows[0];
        return res.json({ ok: brokenSeq === null, checked: Number(checked), brokenSeq: brokenSeq === null ? null : Number(brokenSeq) });
    } catch (error) {
        console.error('Audit verify error:', error);
        return res.status(500).json({ message: 'Could not check the audit log.' });
    }
});

const csvCell = (value) => {
    if (value === null || value === undefined) return '';
    const text = typeof value === 'object' ? JSON.stringify(value) : String(value);
    // Quote every cell, and neutralise spreadsheet formulas (CSV injection).
    const safe = /^[=+\-@\t\r]/.test(text) ? `'${text}` : text;
    return `"${safe.replace(/"/g, '""')}"`;
};

router.get('/export.csv', async (req, res) => {
    let f;
    try {
        f = filters(req.query);
    } catch (error) {
        return res.status(400).json({ message: error.message });
    }
    try {
        const rows = await pool.query(
            `${EVENTS} SELECT ${COLUMNS} FROM labelled ${f.where} ORDER BY created_at DESC, id DESC LIMIT 5000`,
            f.params
        );
        await audit(req, { action: 'AUDIT_EXPORTED', details: { rows: rows.rows.length, filters: req.query } });
        const header = ['time', 'user', 'email', 'role', 'action', 'target', 'details', 'ip'];
        const lines = [header.join(',')].concat(rows.rows.map((r) => header.map((h) => csvCell(r[h])).join(',')));
        res.set('Content-Type', 'text/csv; charset=utf-8');
        res.set('Content-Disposition', `attachment; filename="audit-log-${new Date().toISOString().slice(0, 10)}.csv"`);
        return res.send(`﻿${lines.join('\r\n')}\r\n`);
    } catch (error) {
        console.error('Audit export error:', error);
        return res.status(500).json({ message: 'Could not export the audit log.' });
    }
});

module.exports = router;
