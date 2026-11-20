// Infirmary module (FR-13): medical staff only. Admin and supervisor are refused on purpose
// (cahier des charges 2.1: "Super admin cannot see medical details").
// Sensitive fields are encrypted (crypto.js) and every read and change goes to audit_logs.
//
//   GET    /api/medical/residents                       residents list for the picker
//   GET    /api/medical/residents/:id                   full record (+ audit MEDICAL_VIEW)
//   PUT    /api/medical/residents/:id/record            blood group, allergies, dietary flag
//   POST   /api/medical/residents/:id/consultations     { date, type, notes }
//   POST   /api/medical/residents/:id/treatments        { name, dose, schedule, until }
//   PATCH  /api/medical/treatments/:id/stop

const express = require('express');
const pool = require('../db');
const audit = require('../audit');
const { encrypt, decrypt, encryptJson, decryptJson } = require('../crypto');
const { requireAuth, requireRole } = require('../middleware/auth');

const router = express.Router();
// Dates are returned as 'YYYY-MM-DD' text: a JS Date would shift them by the time zone.
router.use(requireAuth, requireRole('MEDICAL'));

const BLOOD_GROUPS = ['A+', 'A-', 'B+', 'B-', 'AB+', 'AB-', 'O+', 'O-'];
const CONSULTATION_TYPES = ['General check-up', 'Follow-up', 'Injury', 'Dental', 'Vaccination', 'Admission check-up'];

const ACTION_LABELS = {
    MEDICAL_VIEW: 'Opened record',
    MEDICAL_RECORD_UPDATE: 'Updated allergies and dietary flag',
    MEDICAL_CONSULTATION_ADD: 'Added consultation',
    MEDICAL_TREATMENT_ADD: 'Added treatment',
    MEDICAL_TREATMENT_STOP: 'Stopped treatment'
};

class BadRequest extends Error {}

const isValidId = (id) => Number.isInteger(Number(id)) && Number(id) > 0;
const isDate = (value) => typeof value === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(value) && !Number.isNaN(Date.parse(value));

function text(value, field, { max, required = false } = {}) {
    if (value === undefined || value === null || (typeof value === 'string' && !value.trim())) {
        if (required) throw new BadRequest(`${field} is required.`);
        return null;
    }
    if (typeof value !== 'string') throw new BadRequest(`${field} must be text.`);
    const clean = value.trim();
    if (max && clean.length > max) throw new BadRequest(`${field} must be at most ${max} characters.`);
    return clean;
}

const logMedical = (req, residentId, action, details = null) =>
    audit(req, { action, entityType: 'medical_record', entityId: residentId, details });

async function findResident(id) {
    const result = await pool.query(
        `SELECT id, name, initials, file_number, to_char(birth_date, 'YYYY-MM-DD') AS birth_date, status
         FROM residents WHERE id = $1`,
        [id]
    );
    return result.rows[0] || null;
}

// Wraps a handler: checks :id, turns BadRequest into 400 and anything else into 500.
const handle = (fn) => async (req, res) => {
    try {
        if (req.params.id !== undefined && !isValidId(req.params.id)) {
            return res.status(400).json({ message: 'Invalid ID.' });
        }
        return await fn(req, res);
    } catch (error) {
        if (error instanceof BadRequest) return res.status(400).json({ message: error.message });
        console.error('Medical error:', error);
        return res.status(500).json({ message: 'The medical service failed. Try again.' });
    }
};

router.get('/residents', handle(async (req, res) => {
    const result = await pool.query(`
        SELECT r.id, r.name, r.initials, r.file_number AS "fileNumber", r.status,
               m.dietary_flag AS "dietaryFlag",
               (SELECT COUNT(*)::INTEGER FROM medical_treatments t
                 WHERE t.resident_id = r.id AND t.stopped_at IS NULL
                   AND (t.until IS NULL OR t.until >= CURRENT_DATE)) AS "activeTreatments"
        FROM residents r
        LEFT JOIN medical_records m ON m.resident_id = r.id
        ORDER BY r.status = 'Active' DESC, r.name ASC`);
    res.json({ residents: result.rows });
}));

router.get('/residents/:id', handle(async (req, res) => {
    const id = Number(req.params.id);
    const resident = await findResident(id);
    if (!resident) return res.status(404).json({ message: 'Resident not found.' });

    // Logged before reading, so even a failed read leaves a trace.
    await logMedical(req, id, 'MEDICAL_VIEW');

    const [record, consultations, treatments, log] = await Promise.all([
        pool.query('SELECT * FROM medical_records WHERE resident_id = $1', [id]),
        pool.query(`
            SELECT c.id, to_char(c.consulted_on, 'YYYY-MM-DD') AS consulted_on, c.type, c.notes_enc, c.created_at, u.name AS author
            FROM medical_consultations c LEFT JOIN users u ON u.id = c.author_id
            WHERE c.resident_id = $1
            ORDER BY c.consulted_on DESC, c.id DESC`, [id]),
        pool.query(`
            SELECT id, name_enc, dose_enc, schedule_enc, to_char(until, 'YYYY-MM-DD') AS until, stopped_at, created_at
            FROM medical_treatments
            WHERE resident_id = $1 AND stopped_at IS NULL AND (until IS NULL OR until >= CURRENT_DATE)
            ORDER BY created_at DESC`, [id]),
        pool.query(`
            SELECT l.id, l.action, l.created_at, u.name, u.role
            FROM audit_logs l LEFT JOIN users u ON u.id = l.user_id
            WHERE l.entity_type = 'medical_record' AND l.entity_id = $1
            ORDER BY l.created_at DESC
            LIMIT 12`, [id])
    ]);

    const m = record.rows[0];
    res.json({
        resident: {
            id: resident.id,
            name: resident.name,
            initials: resident.initials,
            fileNumber: resident.file_number,
            birthDate: resident.birth_date,
            status: resident.status
        },
        record: {
            bloodGroup: m?.blood_group ?? null,
            allergies: decryptJson(m?.allergies_enc) ?? [],
            dietaryFlag: m?.dietary_flag ?? null,
            updatedAt: m?.updated_at ?? null
        },
        consultations: consultations.rows.map((c) => ({
            id: c.id,
            date: c.consulted_on,
            type: c.type,
            notes: decrypt(c.notes_enc),
            author: c.author
        })),
        treatments: treatments.rows.map((t) => ({
            id: t.id,
            name: decrypt(t.name_enc),
            dose: decrypt(t.dose_enc),
            schedule: decrypt(t.schedule_enc),
            until: t.until
        })),
        accessLog: log.rows.map((l) => ({
            id: l.id,
            who: l.name || 'Unknown user',
            action: ACTION_LABELS[l.action] || l.action,
            at: l.created_at
        }))
    });
}));

router.put('/residents/:id/record', handle(async (req, res) => {
    const id = Number(req.params.id);
    if (!(await findResident(id))) return res.status(404).json({ message: 'Resident not found.' });

    const { bloodGroup = null, allergies = [] } = req.body || {};
    if (bloodGroup !== null && !BLOOD_GROUPS.includes(bloodGroup)) {
        throw new BadRequest(`Blood group must be one of ${BLOOD_GROUPS.join(', ')}.`);
    }
    if (!Array.isArray(allergies) || allergies.length > 30) {
        throw new BadRequest('Allergies must be a list of at most 30 items.');
    }
    const cleanAllergies = [...new Set(allergies.map((a) => text(a, 'Allergy', { max: 80 })).filter(Boolean))];
    const dietaryFlag = text(req.body?.dietaryFlag, 'Dietary flag', { max: 120 });

    await pool.query(`
        INSERT INTO medical_records (resident_id, blood_group, allergies_enc, dietary_flag, updated_by, updated_at)
        VALUES ($1, $2, $3, $4, $5, NOW())
        ON CONFLICT (resident_id) DO UPDATE
        SET blood_group = EXCLUDED.blood_group, allergies_enc = EXCLUDED.allergies_enc,
            dietary_flag = EXCLUDED.dietary_flag, updated_by = EXCLUDED.updated_by, updated_at = NOW()`,
        [id, bloodGroup, encryptJson(cleanAllergies), dietaryFlag, req.user.id]);
    // The audit row names what changed, never the medical values themselves.
    await logMedical(req, id, 'MEDICAL_RECORD_UPDATE');

    res.json({ record: { bloodGroup, allergies: cleanAllergies, dietaryFlag } });
}));

router.post('/residents/:id/consultations', handle(async (req, res) => {
    const id = Number(req.params.id);
    if (!(await findResident(id))) return res.status(404).json({ message: 'Resident not found.' });

    const { date, type } = req.body || {};
    if (!isDate(date)) throw new BadRequest('Date must be in YYYY-MM-DD format.');
    if (new Date(date) > new Date()) throw new BadRequest('A consultation cannot be in the future.');
    if (!CONSULTATION_TYPES.includes(type)) throw new BadRequest('Unknown consultation type.');
    const notes = text(req.body?.notes, 'Notes', { required: true, max: 4000 });

    const result = await pool.query(`
        INSERT INTO medical_consultations (resident_id, consulted_on, type, notes_enc, author_id)
        VALUES ($1, $2, $3, $4, $5)
        RETURNING id, to_char(consulted_on, 'YYYY-MM-DD') AS consulted_on`,
        [id, date, type, encrypt(notes), req.user.id]);
    await logMedical(req, id, 'MEDICAL_CONSULTATION_ADD', { consultationId: result.rows[0].id });

    res.status(201).json({
        consultation: { id: result.rows[0].id, date: result.rows[0].consulted_on, type, notes, author: req.user.name }
    });
}));

router.post('/residents/:id/treatments', handle(async (req, res) => {
    const id = Number(req.params.id);
    if (!(await findResident(id))) return res.status(404).json({ message: 'Resident not found.' });

    const name = text(req.body?.name, 'Treatment', { required: true, max: 120 });
    const dose = text(req.body?.dose, 'Dose', { max: 60 });
    const schedule = text(req.body?.schedule, 'Schedule', { max: 200 });
    const until = req.body?.until || null;
    if (until !== null && !isDate(until)) throw new BadRequest('End date must be in YYYY-MM-DD format.');
    // A past end date would save a treatment that is hidden straight away (the list shows current ones).
    if (until !== null && (await pool.query('SELECT $1::DATE < CURRENT_DATE AS past', [until])).rows[0].past) {
        throw new BadRequest('The end date cannot be in the past.');
    }

    const result = await pool.query(`
        INSERT INTO medical_treatments (resident_id, name_enc, dose_enc, schedule_enc, until, created_by)
        VALUES ($1, $2, $3, $4, $5, $6)
        RETURNING id, to_char(until, 'YYYY-MM-DD') AS until`,
        [id, encrypt(name), encrypt(dose), encrypt(schedule), until, req.user.id]);
    await logMedical(req, id, 'MEDICAL_TREATMENT_ADD', { treatmentId: result.rows[0].id });

    res.status(201).json({ treatment: { id: result.rows[0].id, name, dose, schedule, until: result.rows[0].until } });
}));

router.patch('/treatments/:id/stop', handle(async (req, res) => {
    const result = await pool.query(`
        UPDATE medical_treatments SET stopped_at = NOW()
        WHERE id = $1 AND stopped_at IS NULL
        RETURNING id, resident_id`, [Number(req.params.id)]);
    if (!result.rows[0]) return res.status(404).json({ message: 'Treatment not found or already stopped.' });

    await logMedical(req, result.rows[0].resident_id, 'MEDICAL_TREATMENT_STOP', { treatmentId: result.rows[0].id });
    res.status(204).end();
}));

module.exports = router;
