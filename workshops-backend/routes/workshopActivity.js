// Workshop sessions, attendance and skills (FR-09, FR-10, FR-11), next to routes/workshops.js.
// Signed-in staff who see the Workshops screen only (src/config/navigation.js).
//
//   GET   /api/workshops/:id/sessions                         latest sessions with present / total
//   POST  /api/workshops/:id/sessions                         open today's session
//   GET   /api/workshops/:id/attendance?session=ID            roster of one session (default: today, else latest)
//   PUT   /api/workshops/sessions/:id/attendance/:residentId  { present } manual tick
//   PATCH /api/workshops/sessions/:id/attendance/:residentId/times  { entry?: 'HH:MM', exit?: 'HH:MM' | null }
//   PATCH /api/workshops/sessions/:id/close
//   GET   /api/workshops/:id/skills                           skills with validated count + enrolled residents
//   POST  /api/workshops/:id/skills                           { name }
//   POST  /api/workshops/skills/:id/validations               { residentId }
//
// RFID: the ESP32 posts to /api/rfid/scan, which writes access_logs. A GRANTED scan on the
// workshop's reader during an open session counts as present (method RFID) for an enrolled resident.
// Entry = first scan of the day, exit = last scan at least a minute later. Residents still inside
// when the session is closed leave at its planned end time (SESSION_END). Staff can correct both
// times while the session is open.
//
// Points (rule B, decided with the team): when the session is closed, each present resident gets the
// WORKSHOP_EFFORT rule's points from the share of the PLANNED session time they were inside
// (time before the start or after the end does not count):
//     >= 80 %  -> full points (rule default, 15)      50-80 % -> half (8)      < 50 % -> none
// The award is a normal APPROVED transaction linked to the attendance row, shown in the points history.
// Dates and times are returned as text: a JS Date would shift them by the time zone.

const express = require('express');
const pool = require('../db');
const audit = require('../audit');
const { requireAuth, requireRole } = require('../middleware/auth');
const { recordAttendanceAward } = require('./points');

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

// Writes: administrator, supervisor and supervision staff anywhere; a trainer only in their own workshops.
async function assertCanRecord(req, workshopId) {
    if (['ADMIN', 'SUPERVISOR', 'SUPERVISION'].includes(req.user.role)) return;
    const own = await pool.query('SELECT 1 FROM workshops WHERE id = $1 AND trainer_id = $2', [workshopId, req.user.id]);
    if (!own.rows[0]) throw new HttpError(403, 'Only the trainer of this workshop can record here.');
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

    // A later scan is the exit. Times entered by staff are kept.
    await pool.query(`
        UPDATE attendance a SET left_at = x.last_scan, exit_method = 'RFID'
        FROM (
            SELECT a2.id, MAX(l.scanned_at) AS last_scan
            FROM attendance a2
            JOIN workshop_sessions s ON s.id = a2.session_id
            JOIN workshops w ON w.id = s.workshop_id
            JOIN access_logs l ON l.reader_code = w.reader_code AND l.resident_id = a2.resident_id
                 AND l.access_result = 'GRANTED' AND l.scanned_at::DATE = s.session_date
                 AND l.scanned_at >= a2.marked_at + INTERVAL '1 minute'
            WHERE a2.session_id = $1 AND s.status = 'OPEN' AND a2.present
              AND (a2.exit_method IS NULL OR a2.exit_method = 'RFID')
            GROUP BY a2.id
        ) x
        WHERE a.id = x.id AND a.left_at IS DISTINCT FROM x.last_scan`, [sessionId]);
}

const HHMM = /^([01]\d|2[0-3]):[0-5]\d$/;

// Minutes inside the planned session window, and the planned length (null when the schedule has no hours).
const PRESENCE_SQL = `
    CASE WHEN s.start_time IS NOT NULL AND s.end_time IS NOT NULL AND a.left_at IS NOT NULL THEN
        GREATEST(0, FLOOR(EXTRACT(EPOCH FROM
            LEAST(a.left_at, s.session_date + s.end_time) - GREATEST(a.marked_at, s.session_date + s.start_time)) / 60))::INTEGER
    END AS "insideMinutes",
    CASE WHEN s.start_time IS NOT NULL AND s.end_time IS NOT NULL THEN
        (EXTRACT(EPOCH FROM s.end_time - s.start_time) / 60)::INTEGER
    END AS "plannedMinutes"`;

const FULL_SHARE = 0.8;
const HALF_SHARE = 0.5;

// Rule B: full points from 80 % of the planned time, half from 50 %, none below.
function effortPoints(insideMinutes, plannedMinutes, fullPoints) {
    if (!plannedMinutes || insideMinutes == null) return 0;
    const share = insideMinutes / plannedMinutes;
    if (share >= FULL_SHARE) return fullPoints;
    if (share >= HALF_SHARE) return Math.round(fullPoints / 2);
    return 0;
}

const duration = (m) => (m < 60 ? `${m} min` : `${Math.floor(m / 60)} h ${String(m % 60).padStart(2, '0')}`);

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
    await assertCanRecord(req, workshop.id);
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
               to_char(a.left_at, 'HH24:MI') AS "exitTime", a.exit_method AS "exitMethod",
               FLOOR(EXTRACT(EPOCH FROM a.left_at - a.marked_at) / 60)::INTEGER AS minutes,
               ${PRESENCE_SQL},
               (SELECT t.amount FROM point_transactions t WHERE t.attendance_id = a.id AND t.status = 'APPROVED') AS points,
               EXISTS (SELECT 1 FROM rfid_cards c WHERE c.resident_id = r.id AND c.status = 'ACTIVE') AS "hasCard",
               (SELECT c.uid FROM rfid_cards c WHERE c.resident_id = r.id AND c.status = 'ACTIVE' LIMIT 1) AS "cardUid"
        FROM workshop_enrollments e
        JOIN residents r ON r.id = e.resident_id
        LEFT JOIN attendance a ON a.resident_id = r.id AND a.session_id = $2
        LEFT JOIN workshop_sessions s ON s.id = a.session_id
        WHERE e.workshop_id = $1
        ORDER BY r.name ASC`, [id, session?.id ?? null]);

    const today = await pool.query(`SELECT to_char(CURRENT_DATE, 'YYYY-MM-DD') AS today`);
    res.json({ session, today: today.rows[0].today, rows: rows.rows });
}));

router.put('/sessions/:id/attendance/:residentId', ...staff, handle(async (req, res) => {
    const session = await findSession(toId(req.params.id));
    await assertCanRecord(req, session.workshop_id);
    const residentId = toId(req.params.residentId);
    if (session.status !== 'OPEN') throw new HttpError(409, 'This session is closed.');
    if (typeof req.body?.present !== 'boolean') throw new HttpError(400, 'present must be true or false.');

    const enrolled = await pool.query(
        'SELECT 1 FROM workshop_enrollments WHERE workshop_id = $1 AND resident_id = $2',
        [session.workshop_id, residentId]);
    if (!enrolled.rows[0]) throw new HttpError(400, 'This resident is not enrolled in the workshop.');

    const present = req.body.present;
    // Ticking an already-present resident again keeps their times; unticking clears them.
    await pool.query(`
        INSERT INTO attendance (session_id, resident_id, present, method, marked_at)
        VALUES ($1, $2, $3, CASE WHEN $3 THEN 'MANUAL' END, CASE WHEN $3 THEN LOCALTIMESTAMP(0) END)
        ON CONFLICT (session_id, resident_id) DO UPDATE
        SET present = EXCLUDED.present, method = EXCLUDED.method, marked_at = EXCLUDED.marked_at,
            left_at = NULL, exit_method = NULL
        WHERE attendance.present IS DISTINCT FROM EXCLUDED.present`,
        [session.id, residentId, present]);
    const result = await pool.query(
        `SELECT present, method, to_char(marked_at, 'HH24:MI') AS time FROM attendance
         WHERE session_id = $1 AND resident_id = $2`, [session.id, residentId]);
    await audit(req, {
        action: present ? 'ATTENDANCE_MARKED' : 'ATTENDANCE_UNMARKED',
        entityType: 'workshop_session', entityId: session.id, details: { residentId }
    });
    res.json(result.rows[0]);
}));

// Corrects the entry and/or exit time of a present resident (forgotten badge, late tick).
router.patch('/sessions/:id/attendance/:residentId/times', ...staff, handle(async (req, res) => {
    const session = await findSession(toId(req.params.id));
    await assertCanRecord(req, session.workshop_id);
    const residentId = toId(req.params.residentId);
    if (session.status !== 'OPEN') throw new HttpError(409, 'This session is closed.');

    const { entry, exit } = req.body ?? {};
    if (entry === undefined && exit === undefined) throw new HttpError(400, 'Give an entry or exit time.');
    if (entry !== undefined && (typeof entry !== 'string' || !HHMM.test(entry))) {
        throw new HttpError(400, 'The entry time must be HH:MM.');
    }
    if (exit !== undefined && exit !== null && (typeof exit !== 'string' || !HHMM.test(exit))) {
        throw new HttpError(400, 'The exit time must be HH:MM.');
    }

    const current = await pool.query(
        `SELECT to_char(marked_at, 'HH24:MI') AS entry, to_char(left_at, 'HH24:MI') AS exit
         FROM attendance WHERE session_id = $1 AND resident_id = $2 AND present`, [session.id, residentId]);
    if (!current.rows[0]) throw new HttpError(400, 'Mark the resident present first.');

    const newEntry = entry ?? current.rows[0].entry;
    const newExit = exit === undefined ? current.rows[0].exit : exit;
    if (newExit && newExit < newEntry) throw new HttpError(400, 'The exit time must be after the entry time.');

    const future = await pool.query(
        `SELECT ($1::DATE + $2::TIME) > LOCALTIMESTAMP + INTERVAL '1 minute' AS bad`,
        [session.session_date, newExit || newEntry]);
    if (future.rows[0].bad) throw new HttpError(400, 'A time cannot be in the future.');

    const result = await pool.query(`
        UPDATE attendance SET
            marked_at   = CASE WHEN $3::TEXT IS NULL THEN marked_at ELSE s.session_date + $3::TIME END,
            method      = CASE WHEN $3::TEXT IS NULL THEN method ELSE 'MANUAL' END,
            left_at     = CASE WHEN $5 THEN left_at WHEN $4::TEXT IS NULL THEN NULL ELSE s.session_date + $4::TIME END,
            exit_method = CASE WHEN $5 THEN exit_method WHEN $4::TEXT IS NULL THEN NULL ELSE 'MANUAL' END
        FROM workshop_sessions s
        WHERE s.id = attendance.session_id AND attendance.session_id = $1 AND attendance.resident_id = $2
        RETURNING to_char(marked_at, 'HH24:MI') AS time, to_char(left_at, 'HH24:MI') AS "exitTime"`,
        [session.id, residentId, entry ?? null, exit ?? null, exit === undefined]);
    await audit(req, {
        action: 'ATTENDANCE_TIMES_CHANGED', entityType: 'workshop_session', entityId: session.id,
        details: { residentId, before: current.rows[0], after: { entry: result.rows[0].time, exit: result.rows[0].exitTime } }
    });
    res.json(result.rows[0]);
}));

// Closes the session: exit time for residents still inside, then the automatic effort points.
// All in one database transaction, so points are never given twice or for a session left open.
router.patch('/sessions/:id/close', ...staff, handle(async (req, res) => {
    const session = await findSession(toId(req.params.id));
    await assertCanRecord(req, session.workshop_id);
    if (session.status !== 'OPEN') throw new HttpError(409, 'This session is already closed.');
    await syncScans(session.id); // keep scans made since the last refresh

    const client = await pool.connect();
    let awards;
    try {
        await client.query('BEGIN');
        const locked = await client.query(
            "SELECT status FROM workshop_sessions WHERE id = $1 FOR UPDATE", [session.id]);
        if (locked.rows[0].status !== 'OPEN') throw new HttpError(409, 'This session is already closed.');

        // Residents still inside leave at the planned end (or now, if it is earlier or not planned).
        await client.query(`
            UPDATE attendance a
            SET left_at = GREATEST(a.marked_at, LEAST(LOCALTIMESTAMP(0), s.session_date + COALESCE(s.end_time, LOCALTIME(0)))),
                exit_method = 'SESSION_END'
            FROM workshop_sessions s
            WHERE s.id = a.session_id AND a.session_id = $1 AND a.present AND a.left_at IS NULL`, [session.id]);
        await client.query(`UPDATE workshop_sessions SET status = 'CLOSED' WHERE id = $1`, [session.id]);

        const rule = (await client.query(
            "SELECT id, default_amount AS points FROM point_rules WHERE code = 'WORKSHOP_EFFORT' AND active AND type = 'AWARD'")).rows[0];
        const rows = (await client.query(`
            SELECT a.id, a.resident_id AS "residentId", r.name, w.name AS workshop,
                   to_char(s.session_date, 'DD/MM') AS day,
                   to_char(a.marked_at, 'HH24:MI') AS entry, to_char(a.left_at, 'HH24:MI') AS exit,
                   ${PRESENCE_SQL}
            FROM attendance a
            JOIN workshop_sessions s ON s.id = a.session_id
            JOIN workshops w ON w.id = s.workshop_id
            JOIN residents r ON r.id = a.resident_id
            WHERE a.session_id = $1 AND a.present
            ORDER BY r.name`, [session.id])).rows;

        awards = [];
        for (const row of rows) {
            const percent = row.plannedMinutes ? Math.round((100 * row.insideMinutes) / row.plannedMinutes) : null;
            const points = rule ? effortPoints(row.insideMinutes, row.plannedMinutes, rule.points) : 0;
            if (points > 0) {
                await recordAttendanceAward(client, {
                    residentId: row.residentId,
                    attendanceId: row.id,
                    ruleId: rule.id,
                    amount: points,
                    reason: `${row.workshop} ${row.day} · ${row.entry}–${row.exit} · `
                        + `${duration(row.insideMinutes)} (${percent} % of the session)`,
                    actor: req.user,
                    ip: req.ip
                });
            }
            awards.push({ residentId: row.residentId, name: row.name, percent, points });
        }
        await client.query('COMMIT');
    } catch (error) {
        await client.query('ROLLBACK').catch(() => {});
        throw error;
    } finally {
        client.release();
    }

    await audit(req, {
        action: 'SESSION_CLOSED', entityType: 'workshop_session', entityId: session.id,
        details: { awards: awards.map(({ residentId, percent, points }) => ({ residentId, percent, points })) }
    });
    res.json({ awards });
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
    await assertCanRecord(req, id);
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
    await assertCanRecord(req, skill.rows[0].workshop_id);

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
module.exports.syncScans = syncScans;
