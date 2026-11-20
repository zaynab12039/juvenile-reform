// Workshop sessions, attendance and skills (FR-09, FR-10, FR-11), next to routes/workshops.js.
// Signed-in staff who see the Workshops screen only (src/config/navigation.js).
//
//   GET   /api/workshops/:id/sessions                         latest sessions with present / total
//   POST  /api/workshops/:id/sessions                         open today's session
//   GET   /api/workshops/:id/attendance?session=ID            roster of one session (default: today, else latest)
//   PUT   /api/workshops/sessions/:id/attendance/:residentId  { present } manual tick
//   PATCH /api/workshops/sessions/:id/close
//   GET   /api/workshops/:id/skills                           skills with validated count + enrolled residents
//   POST  /api/workshops/:id/skills                           { name }
//   POST  /api/workshops/skills/:id/validations               { residentId }
//
// RFID: the ESP32 posts to /api/rfid/scan, which writes access_logs. A GRANTED scan on the
// workshop's reader during an open session counts as present (method RFID) for an enrolled resident.
// Dates and times are returned as text: a JS Date would shift them by the time zone.

const express = require('express');
const pool = require('../db');
const audit = require('../audit');
const { requireAuth, requireRole } = require('../middleware/auth');

const router = express.Router();
const staff = [requireAuth, requireRole('ADMIN', 'SUPERVISOR', 'TRAINER', 'SUPERVISION')];

class HttpError extends Error {
    constructor(status, message) {
        super(message);
        this.status = status;
    }
}

const toId = (value) => {
    const id = Number(value);
    if (!Number.isInteger(id) || id <= 0) throw new HttpError(400, 'Invalid ID.');
    return id;
};

const handle = (fn) => async (req, res) => {
    try {
        return await fn(req, res);
    } catch (error) {
        if (error instanceof HttpError) return res.status(error.status).json({ message: error.message });
        console.error('Workshop activity error:', error);
        return res.status(500).json({ message: 'The workshop service failed. Try again.' });
    }
};

async function findWorkshop(id) {
    const result = await pool.query('SELECT id, name, schedule, reader_code FROM workshops WHERE id = $1', [id]);
    if (!result.rows[0]) throw new HttpError(404, 'Workshop not found.');
    return result.rows[0];
}

async function findSession(id) {
    const result = await pool.query(
        `SELECT s.id, s.workshop_id, s.status, s.session_date, w.reader_code
         FROM workshop_sessions s JOIN workshops w ON w.id = s.workshop_id
         WHERE s.id = $1`, [id]);
    if (!result.rows[0]) throw new HttpError(404, 'Session not found.');
    return result.rows[0];
}

const SESSION_COLUMNS = `
    s.id, to_char(s.session_date, 'YYYY-MM-DD') AS date,
    to_char(s.start_time, 'HH24:MI') AS "start", to_char(s.end_time, 'HH24:MI') AS "end", s.status`;

// Turns GRANTED scans on the workshop reader that day into RFID attendance.
// Only residents with no attendance row yet: a manual untick by staff is kept.
async function syncScans(sessionId) {
    await pool.query(`
        INSERT INTO attendance (session_id, resident_id, present, method, marked_at)
        SELECT s.id, l.resident_id, TRUE, 'RFID', MIN(l.scanned_at)
        FROM workshop_sessions s
        JOIN workshops w ON w.id = s.workshop_id
        JOIN access_logs l ON l.reader_code = w.reader_code
             AND l.access_result = 'GRANTED' AND l.scanned_at::DATE = s.session_date
        JOIN workshop_enrollments e ON e.workshop_id = w.id AND e.resident_id = l.resident_id
        WHERE s.id = $1 AND s.status = 'OPEN'
        GROUP BY s.id, l.resident_id
        ON CONFLICT (session_id, resident_id) DO NOTHING`, [sessionId]);
}

router.get('/:id/sessions', ...staff, handle(async (req, res) => {
    const id = toId(req.params.id);
    await findWorkshop(id);
    const result = await pool.query(`
        SELECT ${SESSION_COLUMNS},
               COUNT(a.id) FILTER (WHERE a.present)::INTEGER AS present
        FROM workshop_sessions s
        LEFT JOIN attendance a ON a.session_id = s.id
        WHERE s.workshop_id = $1
        GROUP BY s.id
        ORDER BY s.session_date DESC, s.id DESC
        LIMIT 30`, [id]);
    res.json({ sessions: result.rows });
}));

// Times come from the schedule text when it has them ("Mon, Wed · 09:00 – 11:00").
router.post('/:id/sessions', ...staff, handle(async (req, res) => {
    const workshop = await findWorkshop(toId(req.params.id));
    const times = workshop.schedule?.match(/(\d{1,2}:\d{2})\D+(\d{1,2}:\d{2})/);

    const existing = await pool.query(
        'SELECT id FROM workshop_sessions WHERE workshop_id = $1 AND session_date = CURRENT_DATE', [workshop.id]);
    if (existing.rows[0]) throw new HttpError(409, "Today's session is already open.");

    const result = await pool.query(`
        INSERT INTO workshop_sessions (workshop_id, session_date, start_time, end_time, status)
        VALUES ($1, CURRENT_DATE, $2, $3, 'OPEN')
        RETURNING id`, [workshop.id, times?.[1] ?? null, times?.[2] ?? null]);
    await audit(req, { action: 'SESSION_OPENED', entityType: 'workshop_session', entityId: result.rows[0].id });
    res.status(201).json({ session: { id: result.rows[0].id } });
}));

router.get('/:id/attendance', ...staff, handle(async (req, res) => {
    const id = toId(req.params.id);
    await findWorkshop(id);

    let session;
    if (req.query.session) {
        const result = await pool.query(
            `SELECT ${SESSION_COLUMNS} FROM workshop_sessions s WHERE s.id = $1 AND s.workshop_id = $2`,
            [toId(req.query.session), id]);
        session = result.rows[0];
        if (!session) throw new HttpError(404, 'Session not found.');
    } else {
        // Today's session first, otherwise the most recent one.
        const result = await pool.query(`
            SELECT ${SESSION_COLUMNS} FROM workshop_sessions s
            WHERE s.workshop_id = $1 AND s.session_date <= CURRENT_DATE
            ORDER BY s.session_date DESC, s.id DESC LIMIT 1`, [id]);
        session = result.rows[0] || null;
    }

    if (session) await syncScans(session.id);

    const rows = await pool.query(`
        SELECT r.id AS "residentId", r.name, r.file_number AS "fileNumber",
               COALESCE(a.present, FALSE) AS present, a.method,
               to_char(a.marked_at, 'HH24:MI') AS time,
               EXISTS (SELECT 1 FROM rfid_cards c WHERE c.resident_id = r.id AND c.status = 'ACTIVE') AS "hasCard",
               (SELECT c.uid FROM rfid_cards c WHERE c.resident_id = r.id AND c.status = 'ACTIVE' LIMIT 1) AS "cardUid"
        FROM workshop_enrollments e
        JOIN residents r ON r.id = e.resident_id
        LEFT JOIN attendance a ON a.resident_id = r.id AND a.session_id = $2
        WHERE e.workshop_id = $1
        ORDER BY r.name ASC`, [id, session?.id ?? null]);

    const today = await pool.query(`SELECT to_char(CURRENT_DATE, 'YYYY-MM-DD') AS today`);
    res.json({ session, today: today.rows[0].today, rows: rows.rows });
}));

router.put('/sessions/:id/attendance/:residentId', ...staff, handle(async (req, res) => {
    const session = await findSession(toId(req.params.id));
    const residentId = toId(req.params.residentId);
    if (session.status !== 'OPEN') throw new HttpError(409, 'This session is closed.');
    if (typeof req.body?.present !== 'boolean') throw new HttpError(400, 'present must be true or false.');

    const enrolled = await pool.query(
        'SELECT 1 FROM workshop_enrollments WHERE workshop_id = $1 AND resident_id = $2',
        [session.workshop_id, residentId]);
    if (!enrolled.rows[0]) throw new HttpError(400, 'This resident is not enrolled in the workshop.');

    const present = req.body.present;
    const result = await pool.query(`
        INSERT INTO attendance (session_id, resident_id, present, method, marked_at)
        VALUES ($1, $2, $3, CASE WHEN $3 THEN 'MANUAL' END, CASE WHEN $3 THEN NOW() END)
        ON CONFLICT (session_id, resident_id) DO UPDATE
        SET present = EXCLUDED.present, method = EXCLUDED.method, marked_at = EXCLUDED.marked_at
        RETURNING present, method, to_char(marked_at, 'HH24:MI') AS time`,
        [session.id, residentId, present]);
    await audit(req, {
        action: present ? 'ATTENDANCE_MARKED' : 'ATTENDANCE_UNMARKED',
        entityType: 'workshop_session', entityId: session.id, details: { residentId }
    });
    res.json(result.rows[0]);
}));

router.patch('/sessions/:id/close', ...staff, handle(async (req, res) => {
    const session = await findSession(toId(req.params.id));
    if (session.status !== 'OPEN') throw new HttpError(409, 'This session is already closed.');
    await syncScans(session.id); // keep scans made since the last refresh
    await pool.query(`UPDATE workshop_sessions SET status = 'CLOSED' WHERE id = $1`, [session.id]);
    await audit(req, { action: 'SESSION_CLOSED', entityType: 'workshop_session', entityId: session.id });
    res.status(204).end();
}));

router.get('/:id/skills', ...staff, handle(async (req, res) => {
    const id = toId(req.params.id);
    await findWorkshop(id);
    const [skills, enrolled] = await Promise.all([
        pool.query(`
            SELECT k.id, k.name,
                   COUNT(v.id) FILTER (WHERE v.validated AND e.id IS NOT NULL)::INTEGER AS validated,
                   COALESCE(ARRAY_AGG(v.resident_id) FILTER (WHERE v.validated AND e.id IS NOT NULL), '{}') AS "residentIds"
            FROM skills k
            LEFT JOIN skill_validations v ON v.skill_id = k.id
            LEFT JOIN workshop_enrollments e ON e.workshop_id = k.workshop_id AND e.resident_id = v.resident_id
            WHERE k.workshop_id = $1
            GROUP BY k.id
            ORDER BY k.id ASC`, [id]),
        pool.query(`
            SELECT r.id, r.name FROM workshop_enrollments e JOIN residents r ON r.id = e.resident_id
            WHERE e.workshop_id = $1 ORDER BY r.name ASC`, [id])
    ]);
    res.json({ skills: skills.rows, residents: enrolled.rows });
}));

router.post('/:id/skills', ...staff, handle(async (req, res) => {
    const id = toId(req.params.id);
    await findWorkshop(id);
    const name = typeof req.body?.name === 'string' ? req.body.name.trim() : '';
    if (!name) throw new HttpError(400, 'Enter the skill name.');
    if (name.length > 150) throw new HttpError(400, 'The skill name must be at most 150 characters.');

    const result = await pool.query(`
        INSERT INTO skills (workshop_id, name) VALUES ($1, $2)
        ON CONFLICT (workshop_id, name) DO NOTHING
        RETURNING id, name`, [id, name]);
    if (!result.rows[0]) throw new HttpError(409, 'This workshop already has that skill.');
    await audit(req, { action: 'SKILL_ADDED', entityType: 'workshop', entityId: id, details: { skillId: result.rows[0].id } });
    res.status(201).json({ skill: { ...result.rows[0], validated: 0, residentIds: [] } });
}));

router.post('/skills/:id/validations', ...staff, handle(async (req, res) => {
    const skillId = toId(req.params.id);
    const residentId = toId(req.body?.residentId);
    const skill = await pool.query('SELECT id, workshop_id FROM skills WHERE id = $1', [skillId]);
    if (!skill.rows[0]) throw new HttpError(404, 'Skill not found.');

    const enrolled = await pool.query(
        'SELECT 1 FROM workshop_enrollments WHERE workshop_id = $1 AND resident_id = $2',
        [skill.rows[0].workshop_id, residentId]);
    if (!enrolled.rows[0]) throw new HttpError(400, 'This resident is not enrolled in the workshop.');

    await pool.query(`
        INSERT INTO skill_validations (skill_id, resident_id, validated, validated_at)
        VALUES ($1, $2, TRUE, NOW())
        ON CONFLICT (skill_id, resident_id) DO UPDATE SET validated = TRUE, validated_at = NOW()`,
        [skillId, residentId]);
    await audit(req, { action: 'SKILL_VALIDATED', entityType: 'skill', entityId: skillId, details: { residentId } });
    res.status(201).json({ ok: true });
}));

module.exports = router;
