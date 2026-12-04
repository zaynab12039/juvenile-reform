// Social follow-up: case per resident, rehabilitation plan and confidential notes.
// A social worker sees and writes only the cases assigned to them; the supervisor sees every case
// and assigns them. Opening a case is logged (sensitive data, US-22). Never shown to families.
//
//   GET   /api/social/cases                          list (assigned only for a social worker)
//   GET   /api/social/cases/:residentId              case, goals and notes (logged)
//   PUT   /api/social/cases/:residentId              { familyContact?, nextMeeting? }
//   PUT   /api/social/cases/:residentId/assign       { socialWorkerId | null }  supervisor
//   POST  /api/social/cases/:residentId/notes        { type, body }
//   POST  /api/social/cases/:residentId/goals        { category, title, targetDate? }  (5 open goals at most)
//   PATCH /api/social/goals/:id                      { status, reviewNote? }  monthly review

const express = require('express');
const pool = require('../db');
const audit = require('../audit');
const { requireAuth, requireRole } = require('../middleware/auth');

const router = express.Router();
router.use(requireAuth, requireRole('SUPERVISOR', 'SOCIAL_WORKER'));

const NOTE_TYPES = ['MEETING', 'FAMILY', 'COORDINATION', 'PLAN', 'WELLBEING'];
const GOAL_CATEGORIES = ['EDUCATION', 'BEHAVIOR', 'SKILLS', 'FAMILY', 'HEALTH'];
const GOAL_STATUSES = ['IN_PROGRESS', 'ACHIEVED', 'DROPPED'];
const MAX_OPEN_GOALS = 5;

class BadRequest extends Error {
    constructor(message, status = 400) {
        super(message);
        this.status = status;
    }
}

const text = (value, field, { max, required = false } = {}) => {
    if (value === undefined || value === null || (typeof value === 'string' && !value.trim())) {
        if (required) throw new BadRequest(`${field} is required.`);
        return null;
    }
    if (typeof value !== 'string') throw new BadRequest(`${field} must be text.`);
    const trimmed = value.trim();
    if (trimmed.length > max) throw new BadRequest(`${field} is too long (${max} characters at most).`);
    return trimmed;
};

const positiveId = (value, field) => {
    const id = Number(value);
    if (!Number.isInteger(id) || id <= 0) throw new BadRequest(`Invalid ${field}.`);
    return id;
};

const optionalDate = (value, field) => {
    if (value === undefined || value === null || value === '') return null;
    if (typeof value !== 'string' || !/^\d{4}-\d{2}-\d{2}$/.test(value) || Number.isNaN(Date.parse(value))) {
        throw new BadRequest(`${field} must be a date.`);
    }
    return value;
};

const handle = (fn) => async (req, res) => {
    try {
        await fn(req, res);
    } catch (error) {
        if (error instanceof BadRequest) return res.status(error.status).json({ message: error.message });
        console.error('Social follow-up error:', error);
        return res.status(500).json({ message: 'Something went wrong. Try again.' });
    }
};

const isSupervisor = (req) => req.user.role === 'SUPERVISOR';

// The resident exists and the current user may see and write their case.
// A social worker gets the same 404 for a case that is not theirs: it does not reveal anything.
async function caseFor(req, residentId) {
    const row = (await pool.query(
        `SELECT r.id, c.social_worker_id FROM residents r LEFT JOIN social_cases c ON c.resident_id = r.id WHERE r.id = $1`,
        [residentId]
    )).rows[0];
    if (!row || (!isSupervisor(req) && row.social_worker_id !== req.user.id)) throw new BadRequest('Case not found.', 404);
    return row;
}

const CASE_SELECT = `
    SELECT r.id AS "residentId", r.name, r.file_number AS "fileNumber",
           to_char(r.admitted_at, 'YYYY-MM-DD') AS "admittedAt",
           c.social_worker_id AS "socialWorkerId", u.name AS "socialWorker",
           c.family_contact AS "familyContact", to_char(c.next_meeting, 'YYYY-MM-DD') AS "nextMeeting",
           (SELECT COUNT(*)::int FROM social_goals g WHERE g.resident_id = r.id AND g.status = 'IN_PROGRESS') AS "openGoals",
           (SELECT to_char(MAX(n.created_at), 'YYYY-MM-DD') FROM social_notes n WHERE n.resident_id = r.id) AS "lastNote"
    FROM residents r
    LEFT JOIN social_cases c ON c.resident_id = r.id
    LEFT JOIN users u ON u.id = c.social_worker_id`;

router.get('/cases', handle(async (req, res) => {
    const result = isSupervisor(req)
        ? await pool.query(`${CASE_SELECT} ORDER BY c.next_meeting NULLS LAST, r.name`)
        : await pool.query(`${CASE_SELECT} WHERE c.social_worker_id = $1 ORDER BY c.next_meeting NULLS LAST, r.name`, [req.user.id]);
    let socialWorkers = [];
    if (isSupervisor(req)) {
        socialWorkers = (await pool.query("SELECT id, name FROM users WHERE role = 'SOCIAL_WORKER' AND active ORDER BY name")).rows;
    }
    res.json({ cases: result.rows, socialWorkers, canAssign: isSupervisor(req) });
}));

async function loadCase(residentId) {
    const [info, goals, notes] = await Promise.all([
        pool.query(`${CASE_SELECT} WHERE r.id = $1`, [residentId]),
        pool.query(
            `SELECT g.id, g.category, g.title, to_char(g.target_date, 'YYYY-MM-DD') AS "targetDate", g.status,
                    g.last_review_note AS "lastReviewNote", to_char(g.last_reviewed_at, 'YYYY-MM-DD') AS "lastReviewedAt",
                    to_char(g.created_at, 'YYYY-MM-DD') AS "createdAt"
             FROM social_goals g WHERE g.resident_id = $1
             ORDER BY (g.status = 'IN_PROGRESS') DESC, g.created_at`,
            [residentId]
        ),
        pool.query(
            `SELECT n.id, n.type, n.body, to_char(n.created_at, 'YYYY-MM-DD"T"HH24:MI:SS') AS "createdAt", u.name AS author
             FROM social_notes n LEFT JOIN users u ON u.id = n.author_id
             WHERE n.resident_id = $1 ORDER BY n.created_at DESC, n.id DESC LIMIT 100`,
            [residentId]
        )
    ]);
    return { ...info.rows[0], goals: goals.rows, notes: notes.rows };
}

router.get('/cases/:residentId', handle(async (req, res) => {
    const residentId = positiveId(req.params.residentId, 'resident');
    await caseFor(req, residentId);
    await audit(req, { action: 'SOCIAL_CASE_VIEWED', entityType: 'resident', entityId: residentId });
    res.json({ case: await loadCase(residentId) });
}));

router.put('/cases/:residentId', handle(async (req, res) => {
    const residentId = positiveId(req.params.residentId, 'resident');
    await caseFor(req, residentId);
    const familyContact = text(req.body?.familyContact, 'Family contact', { max: 200 });
    const nextMeeting = optionalDate(req.body?.nextMeeting, 'Next meeting');
    await pool.query(
        `INSERT INTO social_cases (resident_id, family_contact, next_meeting) VALUES ($1, $2, $3)
         ON CONFLICT (resident_id) DO UPDATE SET family_contact = $2, next_meeting = $3, updated_at = NOW()`,
        [residentId, familyContact, nextMeeting]
    );
    await audit(req, { action: 'SOCIAL_CASE_UPDATED', entityType: 'resident', entityId: residentId, details: { nextMeeting } });
    res.json({ case: await loadCase(residentId) });
}));

router.put('/cases/:residentId/assign', requireRole('SUPERVISOR'), handle(async (req, res) => {
    const residentId = positiveId(req.params.residentId, 'resident');
    await caseFor(req, residentId);
    const raw = req.body?.socialWorkerId;
    const socialWorkerId = raw === null || raw === '' || raw === undefined ? null : positiveId(raw, 'social worker');
    if (socialWorkerId) {
        const sw = await pool.query("SELECT 1 FROM users WHERE id = $1 AND role = 'SOCIAL_WORKER' AND active", [socialWorkerId]);
        if (!sw.rows[0]) throw new BadRequest('Choose an active social worker.');
    }
    await pool.query(
        `INSERT INTO social_cases (resident_id, social_worker_id) VALUES ($1, $2)
         ON CONFLICT (resident_id) DO UPDATE SET social_worker_id = $2, updated_at = NOW()`,
        [residentId, socialWorkerId]
    );
    await audit(req, { action: 'SOCIAL_CASE_ASSIGNED', entityType: 'resident', entityId: residentId, details: { socialWorkerId } });
    res.json({ case: await loadCase(residentId) });
}));

router.post('/cases/:residentId/notes', handle(async (req, res) => {
    const residentId = positiveId(req.params.residentId, 'resident');
    await caseFor(req, residentId);
    if (!NOTE_TYPES.includes(req.body?.type)) throw new BadRequest('Choose the type of note.');
    const body = text(req.body?.body, 'Note', { max: 4000, required: true });
    if (body.length < 5) throw new BadRequest('Write the note before saving.');
    await pool.query('INSERT INTO social_notes (resident_id, type, body, author_id) VALUES ($1, $2, $3, $4)',
        [residentId, req.body.type, body, req.user.id]);
    await audit(req, { action: 'SOCIAL_NOTE_ADDED', entityType: 'resident', entityId: residentId, details: { type: req.body.type } });
    res.status(201).json({ case: await loadCase(residentId) });
}));

router.post('/cases/:residentId/goals', handle(async (req, res) => {
    const residentId = positiveId(req.params.residentId, 'resident');
    await caseFor(req, residentId);
    if (!GOAL_CATEGORIES.includes(req.body?.category)) throw new BadRequest('Choose the area of the goal.');
    const title = text(req.body?.title, 'Goal', { max: 200, required: true });
    const targetDate = optionalDate(req.body?.targetDate, 'Target date');
    const open = (await pool.query("SELECT COUNT(*)::int AS n FROM social_goals WHERE resident_id = $1 AND status = 'IN_PROGRESS'", [residentId])).rows[0].n;
    if (open >= MAX_OPEN_GOALS) throw new BadRequest(`A plan has ${MAX_OPEN_GOALS} open goals at most. Close one first.`, 409);
    await pool.query(
        'INSERT INTO social_goals (resident_id, category, title, target_date, created_by) VALUES ($1, $2, $3, $4, $5)',
        [residentId, req.body.category, title, targetDate, req.user.id]
    );
    await audit(req, { action: 'SOCIAL_GOAL_ADDED', entityType: 'resident', entityId: residentId, details: { category: req.body.category } });
    res.status(201).json({ case: await loadCase(residentId) });
}));

router.patch('/goals/:id', handle(async (req, res) => {
    const id = positiveId(req.params.id, 'goal');
    const goal = (await pool.query('SELECT resident_id FROM social_goals WHERE id = $1', [id])).rows[0];
    if (!goal) throw new BadRequest('Goal not found.', 404);
    await caseFor(req, goal.resident_id);
    if (!GOAL_STATUSES.includes(req.body?.status)) throw new BadRequest('Choose the status.');
    const reviewNote = text(req.body?.reviewNote, 'Review note', { max: 500 });
    await pool.query(
        'UPDATE social_goals SET status = $2, last_review_note = COALESCE($3, last_review_note), last_reviewed_at = NOW() WHERE id = $1',
        [id, req.body.status, reviewNote]
    );
    await audit(req, { action: 'SOCIAL_GOAL_REVIEWED', entityType: 'resident', entityId: goal.resident_id, details: { goalId: id, status: req.body.status } });
    res.json({ case: await loadCase(goal.resident_id) });
}));

module.exports = router;
