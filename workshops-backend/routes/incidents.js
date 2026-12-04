// Incident reports with a review step, separate from points (FR-22).
// Staff on the floor report and add notes; only the supervisor or the administrator reviews and
// closes, and never an incident they reported themselves. Reporting never deducts points.
//
//   GET   /api/incidents?status=&severity=   latest 200
//   GET   /api/incidents/:id                 detail with its follow-up notes
//   POST  /api/incidents                     { residentId, title, location?, severity, description }
//   POST  /api/incidents/:id/notes           { body }
//   PATCH /api/incidents/:id/status          { status: UNDER_REVIEW | CLOSED, note }  (note required to close)

const express = require('express');
const pool = require('../db');
const audit = require('../audit');
const { requireAuth, requireRole } = require('../middleware/auth');

const router = express.Router();
const REVIEWERS = ['ADMIN', 'SUPERVISOR'];
router.use(requireAuth, requireRole('ADMIN', 'SUPERVISOR', 'EDUCATOR', 'TRAINER', 'SUPERVISION'));

const SEVERITIES = ['LOW', 'MEDIUM', 'HIGH'];
const STATUSES = ['OPEN', 'UNDER_REVIEW', 'CLOSED'];

class BadRequest extends Error {
    constructor(message, status = 400) {
        super(message);
        this.status = status;
    }
}

const text = (value, field, { min = 0, max, required = false } = {}) => {
    if (value === undefined || value === null || (typeof value === 'string' && !value.trim())) {
        if (required) throw new BadRequest(`${field} is required.`);
        return null;
    }
    if (typeof value !== 'string') throw new BadRequest(`${field} must be text.`);
    const trimmed = value.trim();
    if (trimmed.length < min) throw new BadRequest(`${field} needs at least ${min} characters.`);
    if (trimmed.length > max) throw new BadRequest(`${field} is too long (${max} characters at most).`);
    return trimmed;
};

const paramId = (req) => {
    const id = Number(req.params.id);
    if (!Number.isInteger(id) || id <= 0) throw new BadRequest('Invalid incident.');
    return id;
};

const handle = (fn) => async (req, res) => {
    try {
        await fn(req, res);
    } catch (error) {
        if (error instanceof BadRequest) return res.status(error.status).json({ message: error.message });
        console.error('Incidents error:', error);
        return res.status(500).json({ message: 'Something went wrong. Try again.' });
    }
};

const INCIDENT_SELECT = `
    SELECT i.id, i.title, i.description, i.location, i.severity, i.status,
           to_char(i.created_at, 'YYYY-MM-DD"T"HH24:MI:SS') AS "createdAt",
           to_char(i.reviewed_at, 'YYYY-MM-DD"T"HH24:MI:SS') AS "reviewedAt",
           r.id AS "residentId", r.name AS "residentName", r.file_number AS "fileNumber",
           i.reported_by AS "reportedById", rep.name AS "reportedBy", rev.name AS "reviewedBy",
           (SELECT COUNT(*)::int FROM incident_notes n WHERE n.incident_id = i.id AND n.kind = 'NOTE') AS "noteCount"
    FROM incidents i
    JOIN residents r ON r.id = i.resident_id
    LEFT JOIN users rep ON rep.id = i.reported_by
    LEFT JOIN users rev ON rev.id = i.reviewed_by`;

async function loadIncident(id) {
    const incident = (await pool.query(`${INCIDENT_SELECT} WHERE i.id = $1`, [id])).rows[0];
    if (!incident) return null;
    const notes = await pool.query(
        `SELECT n.id, n.kind, n.status, n.body, to_char(n.created_at, 'YYYY-MM-DD"T"HH24:MI:SS') AS "createdAt",
                u.name AS author, u.role AS "authorRole"
         FROM incident_notes n LEFT JOIN users u ON u.id = n.author_id
         WHERE n.incident_id = $1 ORDER BY n.created_at, n.id`,
        [id]
    );
    return { ...incident, notes: notes.rows };
}

router.get('/', handle(async (req, res) => {
    const where = [];
    const params = [];
    if (req.query.status && req.query.status !== 'ALL') {
        if (!STATUSES.includes(req.query.status)) throw new BadRequest('Unknown status.');
        params.push(req.query.status);
        where.push(`i.status = $${params.length}`);
    }
    if (req.query.severity && req.query.severity !== 'ALL') {
        if (!SEVERITIES.includes(req.query.severity)) throw new BadRequest('Unknown severity.');
        params.push(req.query.severity);
        where.push(`i.severity = $${params.length}`);
    }
    const result = await pool.query(
        `${INCIDENT_SELECT} ${where.length ? `WHERE ${where.join(' AND ')}` : ''}
         ORDER BY (i.status = 'CLOSED'), i.created_at DESC LIMIT 200`,
        params
    );
    const counts = await pool.query(
        `SELECT COUNT(*) FILTER (WHERE status = 'OPEN')::int AS open,
                COUNT(*) FILTER (WHERE status = 'UNDER_REVIEW')::int AS "underReview",
                COUNT(*) FILTER (WHERE status <> 'CLOSED' AND severity = 'HIGH')::int AS "highOpen"
         FROM incidents`
    );
    res.json({ incidents: result.rows, counts: counts.rows[0] });
}));

router.get('/:id', handle(async (req, res) => {
    const incident = await loadIncident(paramId(req));
    if (!incident) throw new BadRequest('Incident not found.', 404);
    res.json({ incident });
}));

router.post('/', handle(async (req, res) => {
    const body = req.body || {};
    const residentId = Number(body.residentId);
    if (!Number.isInteger(residentId) || residentId <= 0) throw new BadRequest('Choose the resident.');
    const title = text(body.title, 'Summary', { min: 3, max: 200, required: true });
    const description = text(body.description, 'What happened', { min: 10, max: 4000, required: true });
    const location = text(body.location, 'Location', { max: 100 });
    if (!SEVERITIES.includes(body.severity)) throw new BadRequest('Choose the severity.');

    const resident = await pool.query('SELECT 1 FROM residents WHERE id = $1', [residentId]);
    if (!resident.rows[0]) throw new BadRequest('Resident not found.', 404);

    const { rows } = await pool.query(
        `INSERT INTO incidents (resident_id, title, description, location, severity, reported_by)
         VALUES ($1, $2, $3, $4, $5, $6) RETURNING id`,
        [residentId, title, description, location, body.severity, req.user.id]
    );
    const id = rows[0].id;
    await audit(req, { action: 'INCIDENT_REPORTED', entityType: 'incident', entityId: id, details: { residentId, severity: body.severity } });
    res.status(201).json({ incident: await loadIncident(id) });
}));

router.post('/:id/notes', handle(async (req, res) => {
    const id = paramId(req);
    const note = text(req.body?.body, 'Note', { max: 2000, required: true });
    const current = (await pool.query('SELECT status FROM incidents WHERE id = $1', [id])).rows[0];
    if (!current) throw new BadRequest('Incident not found.', 404);
    if (current.status === 'CLOSED') throw new BadRequest('This incident is closed.', 409);
    await pool.query('INSERT INTO incident_notes (incident_id, author_id, body) VALUES ($1, $2, $3)', [id, req.user.id, note]);
    await audit(req, { action: 'INCIDENT_NOTE_ADDED', entityType: 'incident', entityId: id });
    res.status(201).json({ incident: await loadIncident(id) });
}));

router.patch('/:id/status', requireRole(...REVIEWERS), handle(async (req, res) => {
    const id = paramId(req);
    const status = req.body?.status;
    if (!['UNDER_REVIEW', 'CLOSED'].includes(status)) throw new BadRequest('The status must be UNDER_REVIEW or CLOSED.');
    const note = text(req.body?.note, 'Decision note', { max: 2000, required: status === 'CLOSED' });

    const client = await pool.connect();
    try {
        await client.query('BEGIN');
        const current = (await client.query('SELECT status, reported_by FROM incidents WHERE id = $1 FOR UPDATE', [id])).rows[0];
        if (!current) throw new BadRequest('Incident not found.', 404);
        if (current.status === 'CLOSED') throw new BadRequest('This incident is already closed.', 409);
        if (status === 'UNDER_REVIEW' && current.status !== 'OPEN') throw new BadRequest('This incident is already under review.', 409);
        // Four-eyes rule: the person who reported an incident does not close it.
        if (status === 'CLOSED' && current.reported_by === req.user.id) {
            throw new BadRequest('You reported this incident, so another supervisor must close it.', 403);
        }
        await client.query(
            'UPDATE incidents SET status = $2, reviewed_by = $3, reviewed_at = NOW() WHERE id = $1',
            [id, status, req.user.id]
        );
        await client.query(
            `INSERT INTO incident_notes (incident_id, author_id, kind, status, body) VALUES ($1, $2, 'STATUS', $3, $4)`,
            [id, req.user.id, status, note || (status === 'UNDER_REVIEW' ? 'Review started.' : 'Closed.')]
        );
        await client.query('COMMIT');
    } catch (error) {
        await client.query('ROLLBACK');
        throw error;
    } finally {
        client.release();
    }
    await audit(req, { action: status === 'CLOSED' ? 'INCIDENT_CLOSED' : 'INCIDENT_REVIEW_STARTED', entityType: 'incident', entityId: id });
    res.json({ incident: await loadIncident(id) });
}));

module.exports = router;
