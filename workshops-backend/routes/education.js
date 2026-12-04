// Education (FR-12, US-11): classes, attendance, grades out of 20 and literacy level.
// Teachers (EDUCATOR) record for the classes they teach. The supervisor and the administrator
// see every class, create classes and choose the teacher and the enrolled residents.
//
//   GET  /api/education/classes
//   POST /api/education/classes                    { name, level?, schedule?, teacherId?, residentIds[] }  supervisor/admin
//   PUT  /api/education/classes/:id                same body                                              supervisor/admin
//   GET  /api/education/classes/:id?date=YYYY-MM-DD students with literacy, attendance of that day, results, activities
//   PUT  /api/education/classes/:id/attendance     { date, present: { residentId: true|false } }
//   POST /api/education/classes/:id/results        { residentId, assessment, score (0-20), comment?, date? }
//   POST /api/education/classes/:id/activities     { title, note? }
//   POST /api/education/residents/:id/literacy     { level, note?, classId }
// Dates are returned as text: a JS Date would shift them by the time zone.

const express = require('express');
const pool = require('../db');
const audit = require('../audit');
const { requireAuth, requireRole } = require('../middleware/auth');

const router = express.Router();
const MANAGERS = ['ADMIN', 'SUPERVISOR'];
router.use(requireAuth, requireRole('ADMIN', 'SUPERVISOR', 'EDUCATOR'));

const LITERACY = ['NON_READER', 'BEGINNER', 'BASIC', 'INDEPENDENT'];
// Attendance can be corrected for the past week, never for a future day.
const ATTENDANCE_DAYS_BACK = 7;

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

const isDate = (v) => typeof v === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(v) && !Number.isNaN(Date.parse(v));

const handle = (fn) => async (req, res) => {
    try {
        await fn(req, res);
    } catch (error) {
        if (error instanceof BadRequest) return res.status(error.status).json({ message: error.message });
        if (error.code === '23505') return res.status(409).json({ message: 'A class with this name already exists.' });
        console.error('Education error:', error);
        return res.status(500).json({ message: 'Something went wrong. Try again.' });
    }
};

const isManager = (req) => MANAGERS.includes(req.user.role);

// Loads the class and checks that the current user may write to it.
async function classFor(req, id, { write = false } = {}) {
    const row = (await pool.query('SELECT * FROM classes WHERE id = $1', [id])).rows[0];
    if (!row) throw new BadRequest('Class not found.', 404);
    if (write && !isManager(req) && row.teacher_id !== req.user.id) {
        throw new BadRequest('Only the teacher of this class can record for it.', 403);
    }
    return row;
}

async function assertEnrolled(classId, residentId) {
    const r = await pool.query('SELECT 1 FROM class_enrollments WHERE class_id = $1 AND resident_id = $2', [classId, residentId]);
    if (!r.rows[0]) throw new BadRequest('This resident is not enrolled in the class.');
}

const today = async () => (await pool.query("SELECT to_char(CURRENT_DATE, 'YYYY-MM-DD') AS d")).rows[0].d;

// ---- Classes ----------------------------------------------------------------------

router.get('/classes', handle(async (req, res) => {
    const result = await pool.query(
        `SELECT c.id, c.name, c.level, c.schedule, c.teacher_id AS "teacherId", u.name AS "teacherName",
                (SELECT COUNT(*)::int FROM class_enrollments e WHERE e.class_id = c.id) AS "studentCount",
                ARRAY(SELECT e.resident_id FROM class_enrollments e WHERE e.class_id = c.id ORDER BY e.resident_id) AS "residentIds"
         FROM classes c LEFT JOIN users u ON u.id = c.teacher_id
         WHERE c.active
         ORDER BY (c.teacher_id = $1) DESC, c.name`,
        [req.user.id]
    );
    const classes = result.rows.map((c) => ({ ...c, canRecord: isManager(req) || c.teacherId === req.user.id }));
    let teachers = [];
    if (isManager(req)) {
        teachers = (await pool.query("SELECT id, name FROM users WHERE role = 'EDUCATOR' AND active ORDER BY name")).rows;
    }
    res.json({ classes, teachers, canManage: isManager(req) });
}));

async function readClass(body) {
    const name = text(body?.name, 'Class name', { max: 100, required: true });
    const level = text(body?.level, 'Level', { max: 50 });
    const schedule = text(body?.schedule, 'Schedule', { max: 100 });
    const teacherId = body?.teacherId ? positiveId(body.teacherId, 'teacher') : null;
    if (teacherId) {
        const t = await pool.query("SELECT 1 FROM users WHERE id = $1 AND role = 'EDUCATOR' AND active", [teacherId]);
        if (!t.rows[0]) throw new BadRequest('The teacher must be an active educator account.');
    }
    const residentIds = Array.isArray(body?.residentIds) ? [...new Set(body.residentIds.map((v) => positiveId(v, 'resident')))] : [];
    if (residentIds.length) {
        const found = await pool.query('SELECT COUNT(*)::int AS n FROM residents WHERE id = ANY($1::int[])', [residentIds]);
        if (found.rows[0].n !== residentIds.length) throw new BadRequest('One of the residents does not exist.');
    }
    return { name, level, schedule, teacherId, residentIds };
}

async function saveEnrollments(client, classId, residentIds) {
    await client.query('DELETE FROM class_enrollments WHERE class_id = $1 AND NOT (resident_id = ANY($2::int[]))', [classId, residentIds]);
    await client.query(
        `INSERT INTO class_enrollments (class_id, resident_id) SELECT $1, unnest($2::int[]) ON CONFLICT DO NOTHING`,
        [classId, residentIds]
    );
}

router.post('/classes', requireRole(...MANAGERS), handle(async (req, res) => {
    const c = await readClass(req.body);
    const client = await pool.connect();
    let id;
    try {
        await client.query('BEGIN');
        id = (await client.query(
            'INSERT INTO classes (name, level, schedule, teacher_id) VALUES ($1, $2, $3, $4) RETURNING id',
            [c.name, c.level, c.schedule, c.teacherId]
        )).rows[0].id;
        await saveEnrollments(client, id, c.residentIds);
        await client.query('COMMIT');
    } catch (error) {
        await client.query('ROLLBACK');
        throw error;
    } finally {
        client.release();
    }
    await audit(req, { action: 'EDUCATION_CLASS_CREATED', entityType: 'class', entityId: id, details: { name: c.name, students: c.residentIds.length } });
    res.status(201).json({ id });
}));

router.put('/classes/:id', requireRole(...MANAGERS), handle(async (req, res) => {
    const id = positiveId(req.params.id, 'class');
    await classFor(req, id);
    const c = await readClass(req.body);
    const client = await pool.connect();
    try {
        await client.query('BEGIN');
        await client.query('UPDATE classes SET name = $2, level = $3, schedule = $4, teacher_id = $5 WHERE id = $1',
            [id, c.name, c.level, c.schedule, c.teacherId]);
        await saveEnrollments(client, id, c.residentIds);
        await client.query('COMMIT');
    } catch (error) {
        await client.query('ROLLBACK');
        throw error;
    } finally {
        client.release();
    }
    await audit(req, { action: 'EDUCATION_CLASS_UPDATED', entityType: 'class', entityId: id, details: { name: c.name, teacherId: c.teacherId, students: c.residentIds.length } });
    res.json({ id });
}));

// ---- One class: students, attendance, results, activities -----------------------------

router.get('/classes/:id', handle(async (req, res) => {
    const id = positiveId(req.params.id, 'class');
    const cls = await classFor(req, id);
    const date = req.query.date === undefined ? await today() : req.query.date;
    if (!isDate(date)) throw new BadRequest('date must be YYYY-MM-DD.');

    const [students, attendance, results, activities] = await Promise.all([
        pool.query(
            `SELECT r.id, r.name, r.file_number AS "fileNumber", l.level AS literacy,
                    to_char(l.assessed_at, 'YYYY-MM-DD') AS "literacyDate"
             FROM class_enrollments e
             JOIN residents r ON r.id = e.resident_id
             LEFT JOIN LATERAL (
                 SELECT level, assessed_at FROM literacy_assessments a
                 WHERE a.resident_id = r.id ORDER BY assessed_at DESC, id DESC LIMIT 1
             ) l ON TRUE
             WHERE e.class_id = $1
             ORDER BY r.name`,
            [id]
        ),
        pool.query(
            `SELECT a.resident_id AS "residentId", a.present
             FROM class_sessions s JOIN class_attendance a ON a.session_id = s.id
             WHERE s.class_id = $1 AND s.session_date = $2`,
            [id, date]
        ),
        pool.query(
            `SELECT cr.id, cr.resident_id AS "residentId", r.name AS "residentName", cr.assessment,
                    cr.score::float AS score, cr.comment, to_char(cr.assessed_on, 'YYYY-MM-DD') AS date, u.name AS "recordedBy"
             FROM class_results cr JOIN residents r ON r.id = cr.resident_id LEFT JOIN users u ON u.id = cr.recorded_by
             WHERE cr.class_id = $1 ORDER BY cr.assessed_on DESC, cr.id DESC LIMIT 100`,
            [id]
        ),
        pool.query(
            `SELECT a.id, a.title, a.note, to_char(a.activity_date, 'YYYY-MM-DD') AS date, u.name AS "createdBy"
             FROM class_activities a LEFT JOIN users u ON u.id = a.created_by
             WHERE a.class_id = $1 ORDER BY a.activity_date DESC, a.id DESC LIMIT 50`,
            [id]
        )
    ]);

    const marked = Object.fromEntries(attendance.rows.map((a) => [a.residentId, a.present]));
    res.json({
        class: { id: cls.id, name: cls.name, level: cls.level, schedule: cls.schedule },
        canRecord: isManager(req) || cls.teacher_id === req.user.id,
        date,
        attendanceSaved: attendance.rows.length > 0,
        students: students.rows.map((s) => ({ ...s, present: marked[s.id] ?? null })),
        results: results.rows,
        activities: activities.rows
    });
}));

router.put('/classes/:id/attendance', handle(async (req, res) => {
    const id = positiveId(req.params.id, 'class');
    await classFor(req, id, { write: true });
    const date = req.body?.date;
    if (!isDate(date)) throw new BadRequest('Choose the day.');
    const check = await pool.query(
        'SELECT $1::date > CURRENT_DATE AS future, $1::date < CURRENT_DATE - $2::int AS old',
        [date, ATTENDANCE_DAYS_BACK]
    );
    if (check.rows[0].future) throw new BadRequest('Attendance cannot be recorded for a future day.');
    if (check.rows[0].old) throw new BadRequest(`Attendance can be corrected for the last ${ATTENDANCE_DAYS_BACK} days only.`);

    const present = req.body?.present;
    if (!present || typeof present !== 'object' || Array.isArray(present)) throw new BadRequest('present must list the residents.');
    const enrolled = new Set((await pool.query('SELECT resident_id FROM class_enrollments WHERE class_id = $1', [id])).rows.map((r) => r.resident_id));
    const entries = Object.entries(present).map(([rid, value]) => {
        const residentId = positiveId(rid, 'resident');
        if (!enrolled.has(residentId)) throw new BadRequest('A resident is not enrolled in the class.');
        if (typeof value !== 'boolean') throw new BadRequest('present values must be true or false.');
        return [residentId, value];
    });
    if (entries.length === 0) throw new BadRequest('Nobody to mark.');

    const client = await pool.connect();
    try {
        await client.query('BEGIN');
        const sessionId = (await client.query(
            `INSERT INTO class_sessions (class_id, session_date) VALUES ($1, $2)
             ON CONFLICT (class_id, session_date) DO UPDATE SET session_date = EXCLUDED.session_date RETURNING id`,
            [id, date]
        )).rows[0].id;
        for (const [residentId, value] of entries) {
            await client.query(
                `INSERT INTO class_attendance (session_id, resident_id, present, marked_by) VALUES ($1, $2, $3, $4)
                 ON CONFLICT (session_id, resident_id) DO UPDATE SET present = EXCLUDED.present, marked_by = EXCLUDED.marked_by, marked_at = NOW()`,
                [sessionId, residentId, value, req.user.id]
            );
        }
        await client.query('COMMIT');
    } catch (error) {
        await client.query('ROLLBACK');
        throw error;
    } finally {
        client.release();
    }
    const presentCount = entries.filter(([, v]) => v).length;
    await audit(req, { action: 'EDUCATION_ATTENDANCE_SAVED', entityType: 'class', entityId: id, details: { date, present: presentCount, total: entries.length } });
    res.json({ date, present: presentCount, total: entries.length });
}));

router.post('/classes/:id/results', handle(async (req, res) => {
    const id = positiveId(req.params.id, 'class');
    await classFor(req, id, { write: true });
    const residentId = positiveId(req.body?.residentId, 'resident');
    await assertEnrolled(id, residentId);
    const assessment = text(req.body?.assessment, 'Assessment', { max: 120, required: true });
    const score = Number(req.body?.score);
    if (req.body?.score === '' || req.body?.score === null || !Number.isFinite(score) || score < 0 || score > 20) {
        throw new BadRequest('The score must be between 0 and 20.');
    }
    if (Math.round(score * 2) !== score * 2) throw new BadRequest('Use whole or half points (e.g. 12.5).');
    const comment = text(req.body?.comment, 'Comment', { max: 500 });
    const date = req.body?.date || await today();
    if (!isDate(date)) throw new BadRequest('Invalid date.');
    const future = (await pool.query('SELECT $1::date > CURRENT_DATE AS f', [date])).rows[0].f;
    if (future) throw new BadRequest('The assessment date cannot be in the future.');

    const { rows } = await pool.query(
        `INSERT INTO class_results (class_id, resident_id, assessment, score, comment, assessed_on, recorded_by)
         VALUES ($1, $2, $3, $4, $5, $6, $7) RETURNING id`,
        [id, residentId, assessment, score, comment, date, req.user.id]
    );
    await audit(req, { action: 'EDUCATION_RESULT_RECORDED', entityType: 'resident', entityId: residentId, details: { classId: id, assessment, score } });
    res.status(201).json({ id: rows[0].id });
}));

router.post('/classes/:id/activities', handle(async (req, res) => {
    const id = positiveId(req.params.id, 'class');
    await classFor(req, id, { write: true });
    const title = text(req.body?.title, 'Activity', { max: 150, required: true });
    const note = text(req.body?.note, 'Note', { max: 1000 });
    const { rows } = await pool.query(
        'INSERT INTO class_activities (class_id, title, note, created_by) VALUES ($1, $2, $3, $4) RETURNING id',
        [id, title, note, req.user.id]
    );
    await audit(req, { action: 'EDUCATION_ACTIVITY_ADDED', entityType: 'class', entityId: id, details: { title } });
    res.status(201).json({ id: rows[0].id });
}));

router.post('/residents/:id/literacy', handle(async (req, res) => {
    const residentId = positiveId(req.params.id, 'resident');
    const classId = positiveId(req.body?.classId, 'class');
    // A teacher sets the level of a resident in one of their own classes.
    await classFor(req, classId, { write: true });
    await assertEnrolled(classId, residentId);
    const level = req.body?.level;
    if (!LITERACY.includes(level)) throw new BadRequest('Choose a literacy level.');
    const note = text(req.body?.note, 'Note', { max: 500 });
    await pool.query(
        'INSERT INTO literacy_assessments (resident_id, level, note, assessed_by) VALUES ($1, $2, $3, $4)',
        [residentId, level, note, req.user.id]
    );
    await audit(req, { action: 'EDUCATION_LITERACY_SET', entityType: 'resident', entityId: residentId, details: { level } });
    res.status(201).json({ level });
}));

module.exports = router;
