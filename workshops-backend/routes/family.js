// Family portal (FR-18, FR-19, US-17, US-18).
//
// Public
//   POST /api/family/requests                      a guardian asks for access (child's file number + birth date)
// Staff (supervisor, admin)
//   GET  /api/family/requests?status=PENDING|ALL    access requests
//   POST /api/family/requests/:id/verify            { documentsChecked }  opens access
//   POST /api/family/requests/:id/reject            { reason }
// Staff (supervisor, admin, social worker)
//   GET  /api/family/residents/:id/notifications    what was sent to the family, and who read it when
//   POST /api/family/residents/:id/notify           { title, body }  to every verified guardian
// Guardian
//   GET  /api/family/me                             summary of their children (no medical, no incidents)
//   GET  /api/family/notifications
//   POST /api/family/notifications/:id/read         acknowledgement
//
// Email and SMS are logged as SIMULATED: no provider is connected yet.

const express = require('express');
const bcrypt = require('bcryptjs');
const pool = require('../db');
const audit = require('../audit');
const { requireAuth, requireRole } = require('../middleware/auth');

const router = express.Router();

const RELATIONSHIPS = ['MOTHER', 'FATHER', 'LEGAL_GUARDIAN', 'GRANDPARENT', 'SIBLING', 'OTHER'];
const VERIFIERS = ['SUPERVISOR', 'ADMIN'];
const SENDERS = ['SUPERVISOR', 'ADMIN', 'SOCIAL_WORKER'];

class BadRequest extends Error {}

function text(value, field, { max, required = false } = {}) {
    if (value === undefined || value === null || (typeof value === 'string' && !value.trim())) {
        if (required) throw new BadRequest(`${field} is required.`);
        return null;
    }
    if (typeof value !== 'string') throw new BadRequest(`${field} must be text.`);
    const trimmed = value.trim();
    if (trimmed.length > max) throw new BadRequest(`${field} is too long (${max} characters at most).`);
    return trimmed;
}

const idParam = (value) => {
    const id = Number(value);
    if (!Number.isInteger(id) || id <= 0) throw new BadRequest('Invalid id.');
    return id;
};

const initialsOf = (name) => name.split(/\s+/).filter(Boolean).slice(0, 2).map((w) => w[0].toUpperCase()).join('');

function handle(fn) {
    return async (req, res) => {
        try {
            await fn(req, res);
        } catch (error) {
            if (error instanceof BadRequest) return res.status(400).json({ message: error.message });
            console.error('Family portal error:', error);
            return res.status(500).json({ message: 'Something went wrong. Try again.' });
        }
    };
}

// Creates a notification for one guardian, delivered in the portal and logged for email and SMS.
async function notify(client, { userId, residentId = null, kind, title, body, sentBy = null }) {
    const created = await client.query(
        `INSERT INTO family_notifications (user_id, resident_id, kind, title, body, sent_by)
         VALUES ($1, $2, $3, $4, $5, $6) RETURNING id`,
        [userId, residentId, kind, title, body, sentBy]
    );
    const id = created.rows[0].id;
    const contact = await client.query(
        `SELECT u.email, (SELECT phone FROM guardian_links WHERE user_id = u.id AND phone IS NOT NULL LIMIT 1) AS phone
         FROM users u WHERE u.id = $1`,
        [userId]
    );
    const { email, phone } = contact.rows[0];
    await client.query(
        `INSERT INTO notification_deliveries (notification_id, channel, destination, status) VALUES
            ($1, 'PORTAL', NULL, 'DELIVERED'), ($1, 'EMAIL', $2, 'SIMULATED')`,
        [id, email]
    );
    if (phone) {
        await client.query(
            `INSERT INTO notification_deliveries (notification_id, channel, destination, status)
             VALUES ($1, 'SMS', $2, 'SIMULATED')`,
            [id, phone]
        );
    }
    console.log(`[family] notification #${id} "${title}" -> portal, email${phone ? ', sms' : ''} (simulated)`);
    return id;
}

// ---- Public: access request ------------------------------------------------
// At most 5 requests per IP address per hour (cahier des charges 2.3: rate limiting on public endpoints).
const recentRequests = new Map();
function rateLimited(ip) {
    const now = Date.now();
    const list = (recentRequests.get(ip) || []).filter((t) => now - t < 60 * 60 * 1000);
    list.push(now);
    recentRequests.set(ip, list);
    return list.length > 5;
}

router.post('/requests', handle(async (req, res) => {
    if (rateLimited(req.ip)) {
        return res.status(429).json({ message: 'Too many requests from this connection. Try again in an hour.' });
    }
    const name = text(req.body?.name, 'Your name', { max: 150, required: true });
    const email = (text(req.body?.email, 'Email', { max: 255, required: true }) || '').toLowerCase();
    if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) throw new BadRequest('Enter a valid email address.');
    const password = typeof req.body?.password === 'string' ? req.body.password : '';
    if (password.length < 10) throw new BadRequest('The password needs at least 10 characters.');
    const phone = text(req.body?.phone, 'Phone', { max: 30 });
    if (phone && !/^\+?[0-9 ]{8,20}$/.test(phone)) throw new BadRequest('Enter the phone number with digits only, e.g. +216 20 123 456.');
    const relationship = req.body?.relationship;
    if (!RELATIONSHIPS.includes(relationship)) throw new BadRequest('Choose your relationship to the child.');
    const fileNumber = text(req.body?.fileNumber, 'File number', { max: 50, required: true });
    const birthDate = text(req.body?.birthDate, "Child's birth date", { max: 10, required: true });
    if (!/^\d{4}-\d{2}-\d{2}$/.test(birthDate)) throw new BadRequest("Enter the child's birth date.");

    // The file number alone is not enough: the birth date must match too.
    const resident = (await pool.query(
        `SELECT id FROM residents WHERE upper(file_number) = upper($1) AND to_char(birth_date, 'YYYY-MM-DD') = $2`,
        [fileNumber, birthDate]
    )).rows[0];
    if (!resident) {
        throw new BadRequest('No resident matches this file number and birth date. Check them with the center.');
    }

    const existing = (await pool.query('SELECT id FROM users WHERE email = $1', [email])).rows[0];
    if (existing) {
        throw new BadRequest('An account already uses this email. Sign in, or contact the center to add a child.');
    }

    const client = await pool.connect();
    try {
        await client.query('BEGIN');
        const user = (await client.query(
            `INSERT INTO users (name, initials, email, password_hash, role, mfa_required)
             VALUES ($1, $2, $3, $4, 'GUARDIAN', FALSE) RETURNING id`,
            [name, initialsOf(name), email, await bcrypt.hash(password, 10)]
        )).rows[0];
        const link = (await client.query(
            `INSERT INTO guardian_links (user_id, resident_id, relationship, phone)
             VALUES ($1, $2, $3, $4) RETURNING id`,
            [user.id, resident.id, relationship, phone]
        )).rows[0];
        await client.query('COMMIT');
        await audit(req, { userId: user.id, role: 'GUARDIAN', action: 'FAMILY_ACCESS_REQUESTED', entityType: 'guardian_link', entityId: link.id });
    } catch (error) {
        await client.query('ROLLBACK');
        throw error;
    } finally {
        client.release();
    }
    return res.status(201).json({ message: 'Request sent. The center will check your documents before opening your access.' });
}));

// ---- Staff ----------------------------------------------------------------

router.use(requireAuth);

const LINK_SELECT = `
    SELECT l.id, l.relationship, l.phone, l.status, l.documents_checked AS "documentsChecked",
           l.rejection_reason AS "rejectionReason", l.requested_at AS "requestedAt", l.decided_at AS "decidedAt",
           u.id AS "userId", u.name AS "guardianName", u.email,
           r.id AS "residentId", r.name AS "residentName", r.file_number AS "fileNumber",
           d.name AS "decidedBy"
    FROM guardian_links l
    JOIN users u ON u.id = l.user_id
    JOIN residents r ON r.id = l.resident_id
    LEFT JOIN users d ON d.id = l.decided_by`;

router.get('/requests', requireRole(...VERIFIERS), handle(async (req, res) => {
    const all = String(req.query.status || 'PENDING').toUpperCase() === 'ALL';
    const result = await pool.query(
        `${LINK_SELECT} ${all ? '' : "WHERE l.status = 'PENDING'"} ORDER BY l.status = 'PENDING' DESC, l.requested_at DESC LIMIT 200`
    );
    return res.json({ requests: result.rows });
}));

router.post('/requests/:id/verify', requireRole(...VERIFIERS), handle(async (req, res) => {
    const id = idParam(req.params.id);
    const documentsChecked = text(req.body?.documentsChecked, 'Documents checked', { max: 200, required: true });
    const client = await pool.connect();
    try {
        await client.query('BEGIN');
        const updated = (await client.query(
            `UPDATE guardian_links SET status = 'VERIFIED', documents_checked = $2, decided_by = $3,
                    decided_at = NOW(), rejection_reason = NULL
             WHERE id = $1 AND status = 'PENDING' RETURNING user_id, resident_id`,
            [id, documentsChecked, req.user.id]
        )).rows[0];
        if (!updated) {
            await client.query('ROLLBACK');
            return res.status(409).json({ message: 'This request was already decided.' });
        }
        const resident = (await client.query('SELECT name FROM residents WHERE id = $1', [updated.resident_id])).rows[0];
        await notify(client, {
            userId: updated.user_id,
            residentId: updated.resident_id,
            kind: 'ACCESS',
            title: 'Your access is open',
            body: `The center checked your documents. You can now follow ${resident.name}'s progress here.`,
            sentBy: req.user.id
        });
        await client.query('COMMIT');
    } catch (error) {
        await client.query('ROLLBACK');
        throw error;
    } finally {
        client.release();
    }
    await audit(req, { action: 'FAMILY_ACCESS_VERIFIED', entityType: 'guardian_link', entityId: id, details: { documentsChecked } });
    return res.json({ request: (await pool.query(`${LINK_SELECT} WHERE l.id = $1`, [id])).rows[0] });
}));

router.post('/requests/:id/reject', requireRole(...VERIFIERS), handle(async (req, res) => {
    const id = idParam(req.params.id);
    const reason = text(req.body?.reason, 'Reason', { max: 300, required: true });
    const updated = await pool.query(
        `UPDATE guardian_links SET status = 'REJECTED', rejection_reason = $2, decided_by = $3, decided_at = NOW()
         WHERE id = $1 AND status = 'PENDING' RETURNING id`,
        [id, reason, req.user.id]
    );
    if (!updated.rows[0]) return res.status(409).json({ message: 'This request was already decided.' });
    await audit(req, { action: 'FAMILY_ACCESS_REJECTED', entityType: 'guardian_link', entityId: id });
    return res.json({ request: (await pool.query(`${LINK_SELECT} WHERE l.id = $1`, [id])).rows[0] });
}));

router.get('/residents/:id/notifications', requireRole(...SENDERS), handle(async (req, res) => {
    const residentId = idParam(req.params.id);
    const guardians = await pool.query(
        `${LINK_SELECT} WHERE l.resident_id = $1 ORDER BY l.requested_at`, [residentId]
    );
    const sent = await pool.query(
        `SELECT n.id, n.kind, n.title, n.body, n.created_at AS "createdAt", n.read_at AS "readAt",
                g.name AS "guardianName", s.name AS "sentBy",
                COALESCE(json_agg(json_build_object('channel', d.channel, 'status', d.status) ORDER BY d.id)
                         FILTER (WHERE d.id IS NOT NULL), '[]') AS deliveries
         FROM family_notifications n
         JOIN users g ON g.id = n.user_id
         LEFT JOIN users s ON s.id = n.sent_by
         LEFT JOIN notification_deliveries d ON d.notification_id = n.id
         WHERE n.resident_id = $1
         GROUP BY n.id, g.name, s.name
         ORDER BY n.created_at DESC LIMIT 100`,
        [residentId]
    );
    return res.json({ guardians: guardians.rows, notifications: sent.rows });
}));

router.post('/residents/:id/notify', requireRole(...SENDERS), handle(async (req, res) => {
    const residentId = idParam(req.params.id);
    const title = text(req.body?.title, 'Title', { max: 150, required: true });
    const body = text(req.body?.body, 'Message', { max: 2000, required: true });
    const guardians = await pool.query(
        "SELECT user_id FROM guardian_links WHERE resident_id = $1 AND status = 'VERIFIED'", [residentId]
    );
    if (guardians.rows.length === 0) {
        return res.status(409).json({ message: 'This resident has no verified guardian yet.' });
    }
    const client = await pool.connect();
    try {
        await client.query('BEGIN');
        for (const g of guardians.rows) {
            await notify(client, { userId: g.user_id, residentId, kind: 'MESSAGE', title, body, sentBy: req.user.id });
        }
        await client.query('COMMIT');
    } catch (error) {
        await client.query('ROLLBACK');
        throw error;
    } finally {
        client.release();
    }
    await audit(req, { action: 'FAMILY_NOTIFIED', entityType: 'resident', entityId: residentId, details: { guardians: guardians.rows.length } });
    return res.status(201).json({ sent: guardians.rows.length });
}));

// ---- Guardian -------------------------------------------------------------

router.get('/me', requireRole('GUARDIAN'), handle(async (req, res) => {
    const links = await pool.query(
        `SELECT r.id, r.name, r.initials, to_char(r.admitted_at, 'YYYY-MM-DD') AS admitted_at, COALESCE(r.points, 0) AS points, r.level, r.next_level_at,
                l.relationship
         FROM guardian_links l JOIN residents r ON r.id = l.resident_id
         WHERE l.user_id = $1 AND l.status = 'VERIFIED' ORDER BY r.name`,
        [req.user.id]
    );
    const children = [];
    for (const r of links.rows) {
        // Points: rule name and amount only. The reason text can describe an incident, so it is never shown.
        const points = await pool.query(
            `SELECT to_char(t.created_at, 'YYYY-MM-DD') AS date, t.type, t.amount,
                    COALESCE(pr.label, rw.name, initcap(lower(t.type))) AS label
             FROM point_transactions t
             LEFT JOIN point_rules pr ON pr.id = t.rule_id
             LEFT JOIN rewards rw ON rw.id = t.reward_id
             WHERE t.resident_id = $1 AND t.status = 'APPROVED' AND t.created_at >= NOW() - INTERVAL '30 days'
             ORDER BY t.created_at DESC LIMIT 20`,
            [r.id]
        );
        const workshops = await pool.query(
            `SELECT w.id, w.name,
                    COUNT(s.id) FILTER (WHERE s.session_date >= date_trunc('month', CURRENT_DATE)) AS sessions,
                    COUNT(a.id) FILTER (WHERE a.present AND s.session_date >= date_trunc('month', CURRENT_DATE)) AS present
             FROM workshop_enrollments e
             JOIN workshops w ON w.id = e.workshop_id
             LEFT JOIN workshop_sessions s ON s.workshop_id = w.id AND s.session_date <= CURRENT_DATE
             LEFT JOIN attendance a ON a.session_id = s.id AND a.resident_id = e.resident_id
             WHERE e.resident_id = $1
             GROUP BY w.id, w.name ORDER BY w.name`,
            [r.id]
        );
        const skills = await pool.query(
            `SELECT k.name, w.name AS workshop, to_char(v.validated_at, 'YYYY-MM-DD') AS date
             FROM skill_validations v JOIN skills k ON k.id = v.skill_id JOIN workshops w ON w.id = k.workshop_id
             WHERE v.resident_id = $1 AND v.validated ORDER BY v.validated_at DESC`,
            [r.id]
        );
        children.push({
            id: r.id,
            name: r.name,
            initials: r.initials,
            relationship: r.relationship,
            admittedAt: r.admitted_at,
            points: r.points,
            level: r.level,
            nextLevelAt: r.next_level_at,
            pointsHistory: points.rows,
            workshops: workshops.rows.map((w) => ({ id: w.id, name: w.name, sessions: Number(w.sessions), present: Number(w.present) })),
            skills: skills.rows
        });
    }
    const pending = await pool.query(
        "SELECT COUNT(*)::int AS n FROM guardian_links WHERE user_id = $1 AND status = 'PENDING'", [req.user.id]
    );
    await audit(req, { action: 'FAMILY_PORTAL_VIEW', entityType: 'user', entityId: req.user.id });
    return res.json({ children, pendingRequests: pending.rows[0].n });
}));

router.get('/notifications', requireRole('GUARDIAN'), handle(async (req, res) => {
    const result = await pool.query(
        `SELECT n.id, n.kind, n.title, n.body, n.created_at AS "createdAt", n.read_at AS "readAt", r.name AS "residentName"
         FROM family_notifications n LEFT JOIN residents r ON r.id = n.resident_id
         WHERE n.user_id = $1 ORDER BY n.created_at DESC LIMIT 100`,
        [req.user.id]
    );
    return res.json({ notifications: result.rows });
}));

router.post('/notifications/:id/read', requireRole('GUARDIAN'), handle(async (req, res) => {
    const id = idParam(req.params.id);
    const updated = await pool.query(
        `UPDATE family_notifications SET read_at = COALESCE(read_at, NOW())
         WHERE id = $1 AND user_id = $2 RETURNING id, read_at AS "readAt"`,
        [id, req.user.id]
    );
    if (!updated.rows[0]) return res.status(404).json({ message: 'Notification not found.' });
    return res.json(updated.rows[0]);
}));

module.exports = router;
