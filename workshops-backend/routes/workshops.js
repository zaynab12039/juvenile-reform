
const express = require('express');
const router = express.Router();
const pool = require('../db');
const audit = require('../audit');
const { requireAuth, requireRole } = require('../middleware/auth');

// Staff who see the Workshops screen read; the administrator and the supervisor change workshops,
// readers and enrolments.
router.use(requireAuth);
const canRead = requireRole('ADMIN', 'SUPERVISOR', 'TRAINER', 'SUPERVISION');
const canWrite = requireRole('ADMIN', 'SUPERVISOR');

// Validate ID
const isValidId = (id) => Number.isInteger(Number(id)) && Number(id) > 0;


// ==========================================
// RFID READERS API
// ==========================================

// GET all RFID readers
router.get('/readers', canRead, async (req, res) => {
    try {
        const result = await pool.query(`
            SELECT
                id,
                reader_code,
                device_name,
                status,
                created_at
            FROM iot_devices
            ORDER BY id ASC
        `);

        res.json(result.rows);

    } catch (error) {
        console.error('Error fetching RFID readers:', error);
        res.status(500).json({
            message: 'Failed to retrieve RFID readers'
        });
    }
});

// GET one RFID reader by reader code
router.get('/readers/:readerCode', canRead, async (req, res) => {
    const { readerCode } = req.params;

    try {
        const result = await pool.query(`
            SELECT
                id,
                reader_code,
                device_name,
                status,
                created_at
            FROM iot_devices
            WHERE reader_code = $1
        `, [readerCode]);

        if (result.rows.length === 0) {
            return res.status(404).json({
                message: 'RFID reader not found'
            });
        }

        res.json(result.rows[0]);

    } catch (error) {
        console.error('Error fetching RFID reader:', error);
        res.status(500).json({
            message: 'Failed to retrieve RFID reader'
        });
    }
});

// POST create a new RFID reader
router.post('/readers', canWrite, async (req, res) => {
    const { reader_code, device_name, status } = req.body;

    const readerStatus = status || 'OFFLINE';

    if (!reader_code || !device_name) {
        return res.status(400).json({
            message: 'Reader code and device name are required'
        });
    }

    if (!['ONLINE', 'OFFLINE'].includes(readerStatus)) {
        return res.status(400).json({
            message: 'Status must be ONLINE or OFFLINE'
        });
    }

    try {
        const result = await pool.query(`
            INSERT INTO iot_devices
                (reader_code, device_name, status)
            VALUES ($1, $2, $3)
            RETURNING id, reader_code, device_name, device_type, status, created_at
        `, [reader_code, device_name, readerStatus]);
        await audit(req, {
            action: 'WORKSHOP_READER_ADDED', entityType: 'iot_device', entityId: result.rows[0].id,
            details: { readerCode: reader_code }
        });

        res.status(201).json({
            message: 'RFID reader created successfully',
            reader: result.rows[0]
        });

    } catch (error) {
        console.error('Error creating RFID reader:', error);

        if (error.code === '23505') {
            return res.status(409).json({
                message: 'This reader code already exists'
            });
        }

        res.status(500).json({
            message: 'Failed to create RFID reader'
        });
    }
});

// PATCH update RFID reader status
router.patch('/readers/:readerCode/status', canWrite, async (req, res) => {
    const { readerCode } = req.params;
    const { status } = req.body;

    if (!['ONLINE', 'OFFLINE'].includes(status)) {
        return res.status(400).json({
            message: 'Status must be ONLINE or OFFLINE'
        });
    }

    try {
        const result = await pool.query(`
            UPDATE iot_devices
            SET status = $1
            WHERE reader_code = $2
            RETURNING id, reader_code, device_name, device_type, status, created_at
        `, [status, readerCode]);

        if (result.rows.length === 0) {
            return res.status(404).json({
                message: 'RFID reader not found'
            });
        }

        await audit(req, {
            action: 'WORKSHOP_READER_STATUS', entityType: 'iot_device', entityId: result.rows[0].id,
            details: { readerCode, status }
        });
        res.json({
            message: 'RFID reader status updated successfully',
            reader: result.rows[0]
        });

    } catch (error) {
        console.error('Error updating RFID reader:', error);
        res.status(500).json({
            message: 'Failed to update RFID reader status'
        });
    }
});

// DELETE an RFID reader
router.delete('/readers/:readerCode', canWrite, async (req, res) => {
    const { readerCode } = req.params;

    try {
        const workshop = await pool.query(`
            SELECT id
            FROM workshops
            WHERE reader_code = $1
            LIMIT 1
        `, [readerCode]);

        if (workshop.rows.length > 0) {
            return res.status(409).json({
                message: 'Cannot delete a reader assigned to a workshop'
            });
        }

        const result = await pool.query(`
            DELETE FROM iot_devices
            WHERE reader_code = $1
            RETURNING id
        `, [readerCode]);

        if (result.rows.length === 0) {
            return res.status(404).json({
                message: 'RFID reader not found'
            });
        }

        await audit(req, {
            action: 'WORKSHOP_READER_DELETED', entityType: 'iot_device', entityId: result.rows[0].id,
            details: { readerCode }
        });
        res.json({
            message: 'RFID reader deleted successfully'
        });

    } catch (error) {
        console.error('Error deleting RFID reader:', error);
        res.status(500).json({
            message: 'Failed to delete RFID reader'
        });
    }
});


// ==========================================
// WORKSHOPS API
// ==========================================
// Each workshop is linked to its trainer's account (trainer_id); `trainer` keeps the displayed name.
// canRecord: the current user may take attendance and validate skills there (routes/workshopActivity.js).

const MANAGERS = ['ADMIN', 'SUPERVISOR'];
const RECORD_ANY = ['ADMIN', 'SUPERVISOR', 'SUPERVISION'];

const WORKSHOP_COLUMNS = `
    w.id, w.name, w.schedule, w.trainer, w.trainer_id AS "trainerId", w.room, w.reader_code AS reader,
    (SELECT COUNT(*)::INTEGER FROM workshop_enrollments e WHERE e.workshop_id = w.id) AS enrolled`;

const withRights = (req) => (w) => ({
    ...w,
    canManage: MANAGERS.includes(req.user.role),
    canRecord: RECORD_ANY.includes(req.user.role) || (req.user.role === 'TRAINER' && w.trainerId === req.user.id)
});

// Validates the form. Returns { values } or { error }.
async function readWorkshopForm(body) {
    const text = (v) => (typeof v === 'string' ? v.trim() : '');
    const name = text(body?.name);
    const schedule = text(body?.schedule);
    const room = text(body?.room);
    const readerCode = text(body?.reader_code);
    const trainerId = Number(body?.trainer_id);

    if (!name || !schedule || !room || !readerCode || !trainerId) return { error: 'All workshop fields are required.' };
    if (name.length > 150) return { error: 'The name must be at most 150 characters.' };
    if (schedule.length > 200) return { error: 'The schedule must be at most 200 characters.' };
    if (room.length > 50) return { error: 'The room must be at most 50 characters.' };
    if (!Number.isInteger(trainerId) || trainerId <= 0) return { error: 'Choose the trainer.' };

    const trainer = await pool.query(
        "SELECT id, name FROM users WHERE id = $1 AND role = 'TRAINER' AND active", [trainerId]);
    if (!trainer.rows[0]) return { error: 'The trainer must be an active trainer account.' };

    return { values: { name, schedule, room, readerCode, trainerId, trainerName: trainer.rows[0].name } };
}

// GET active trainer accounts, for the workshop form
router.get('/trainers', canWrite, async (req, res) => {
    try {
        const result = await pool.query(
            "SELECT id, name FROM users WHERE role = 'TRAINER' AND active ORDER BY name ASC");
        res.json({ trainers: result.rows });
    } catch (error) {
        console.error('Error fetching trainers:', error);
        res.status(500).json({ message: 'Failed to retrieve trainers' });
    }
});

// GET all workshops
router.get('/', canRead, async (req, res) => {
    try {
        const result = await pool.query(`SELECT ${WORKSHOP_COLUMNS} FROM workshops w ORDER BY w.id ASC`);
        res.json(result.rows.map(withRights(req)));
    } catch (error) {
        console.error('Error fetching workshops:', error);
        res.status(500).json({ message: 'Failed to retrieve workshops' });
    }
});

// GET one workshop
router.get('/:id', canRead, async (req, res) => {
    const { id } = req.params;
    if (!isValidId(id)) return res.status(400).json({ message: 'Invalid workshop ID' });
    try {
        const result = await pool.query(`SELECT ${WORKSHOP_COLUMNS} FROM workshops w WHERE w.id = $1`, [id]);
        if (!result.rows[0]) return res.status(404).json({ message: 'Workshop not found' });
        res.json(withRights(req)(result.rows[0]));
    } catch (error) {
        console.error('Error fetching workshop:', error);
        res.status(500).json({ message: 'Failed to retrieve workshop' });
    }
});

// GET residents enrolled in a workshop
router.get('/:id/enrollments', canRead, async (req, res) => {
    const { id } = req.params;
    if (!isValidId(id)) return res.status(400).json({ message: 'Invalid workshop ID' });
    try {
        const result = await pool.query(`
            SELECT r.id, r.name, r.file_number AS "fileNumber", r.status,
                   to_char(e.enrolled_at, 'YYYY-MM-DD') AS "enrolledAt"
            FROM workshop_enrollments e JOIN residents r ON r.id = e.resident_id
            WHERE e.workshop_id = $1
            ORDER BY r.name ASC`, [id]);
        res.json({ residents: result.rows });
    } catch (error) {
        console.error('Error fetching enrollments:', error);
        res.status(500).json({ message: 'Failed to retrieve enrolled residents' });
    }
});

const readerError = (error, res) => {
    if (error.code === '23503') return res.status(400).json({ message: 'The selected RFID reader does not exist' });
    return null;
};

// POST create a workshop
router.post('/', canWrite, async (req, res) => {
    try {
        const form = await readWorkshopForm(req.body);
        if (form.error) return res.status(400).json({ message: form.error });
        const v = form.values;
        const created = await pool.query(`
            INSERT INTO workshops (name, schedule, trainer, trainer_id, room, reader_code)
            VALUES ($1, $2, $3, $4, $5, $6) RETURNING id`,
            [v.name, v.schedule, v.trainerName, v.trainerId, v.room, v.readerCode]);
        const id = created.rows[0].id;
        await audit(req, {
            action: 'WORKSHOP_CREATED', entityType: 'workshop', entityId: id,
            details: { name: v.name, trainerId: v.trainerId, reader: v.readerCode }
        });
        const result = await pool.query(`SELECT ${WORKSHOP_COLUMNS} FROM workshops w WHERE w.id = $1`, [id]);
        res.status(201).json({ message: 'Workshop created successfully', workshop: withRights(req)(result.rows[0]) });
    } catch (error) {
        if (readerError(error, res)) return;
        console.error('Error creating workshop:', error);
        res.status(500).json({ message: 'Failed to create workshop' });
    }
});

// PUT update a workshop
router.put('/:id', canWrite, async (req, res) => {
    const { id } = req.params;
    if (!isValidId(id)) return res.status(400).json({ message: 'Invalid workshop ID' });
    try {
        const form = await readWorkshopForm(req.body);
        if (form.error) return res.status(400).json({ message: form.error });
        const v = form.values;
        const before = await pool.query(
            'SELECT name, schedule, trainer_id AS "trainerId", room, reader_code AS reader FROM workshops WHERE id = $1', [id]);
        if (!before.rows[0]) return res.status(404).json({ message: 'Workshop not found' });

        await pool.query(`
            UPDATE workshops SET name = $1, schedule = $2, trainer = $3, trainer_id = $4, room = $5, reader_code = $6
            WHERE id = $7`, [v.name, v.schedule, v.trainerName, v.trainerId, v.room, v.readerCode, id]);
        const after = { name: v.name, schedule: v.schedule, trainerId: v.trainerId, room: v.room, reader: v.readerCode };
        const changed = Object.keys(after).filter((k) => before.rows[0][k] !== after[k]);
        await audit(req, {
            action: 'WORKSHOP_UPDATED', entityType: 'workshop', entityId: Number(id),
            details: { changed, before: before.rows[0], after }
        });
        const result = await pool.query(`SELECT ${WORKSHOP_COLUMNS} FROM workshops w WHERE w.id = $1`, [id]);
        res.json({ message: 'Workshop updated successfully', workshop: withRights(req)(result.rows[0]) });
    } catch (error) {
        if (readerError(error, res)) return;
        console.error('Error updating workshop:', error);
        res.status(500).json({ message: 'Failed to update workshop' });
    }
});

// DELETE a workshop: only one with no enrolled resident and no attendance history.
router.delete('/:id', canWrite, async (req, res) => {
    const { id } = req.params;
    if (!isValidId(id)) return res.status(400).json({ message: 'Invalid workshop ID' });
    try {
        const existing = await pool.query('SELECT name FROM workshops WHERE id = $1', [id]);
        if (!existing.rows[0]) return res.status(404).json({ message: 'Workshop not found' });

        const used = await pool.query(`
            SELECT EXISTS (SELECT 1 FROM workshop_enrollments WHERE workshop_id = $1) AS enrolled,
                   EXISTS (SELECT 1 FROM workshop_sessions WHERE workshop_id = $1) AS sessions`, [id]);
        if (used.rows[0].enrolled) {
            return res.status(409).json({ message: 'Remove the enrolled residents before deleting this workshop.' });
        }
        if (used.rows[0].sessions) {
            return res.status(409).json({ message: 'This workshop has attendance history and cannot be deleted.' });
        }

        await pool.query('DELETE FROM workshops WHERE id = $1', [id]);
        await audit(req, {
            action: 'WORKSHOP_DELETED', entityType: 'workshop', entityId: Number(id), details: { name: existing.rows[0].name }
        });
        res.json({ message: 'Workshop deleted successfully' });
    } catch (error) {
        console.error('Error deleting workshop:', error);
        res.status(500).json({ message: 'Failed to delete workshop' });
    }
});

// POST enroll a resident (active residents only)
router.post('/:id/enroll', canWrite, async (req, res) => {
    const { id } = req.params;
    const residentId = req.body?.resident_id;
    if (!isValidId(id) || !isValidId(residentId)) {
        return res.status(400).json({ message: 'Valid workshop ID and resident ID are required' });
    }
    try {
        const resident = await pool.query('SELECT status FROM residents WHERE id = $1', [residentId]);
        if (!resident.rows[0]) return res.status(404).json({ message: 'Workshop or resident not found' });
        if (resident.rows[0].status !== 'Active') {
            return res.status(400).json({ message: 'Only an active resident can be enrolled.' });
        }

        const result = await pool.query(`
            INSERT INTO workshop_enrollments (workshop_id, resident_id)
            VALUES ($1, $2)
            ON CONFLICT (workshop_id, resident_id) DO NOTHING
            RETURNING id, workshop_id, resident_id, enrolled_at`, [id, residentId]);
        if (result.rows.length === 0) {
            return res.status(409).json({ message: 'Resident is already enrolled in this workshop' });
        }
        await audit(req, {
            action: 'WORKSHOP_ENROLLED', entityType: 'workshop', entityId: Number(id), details: { residentId: Number(residentId) }
        });
        res.status(201).json({ message: 'Resident enrolled successfully', enrollment: result.rows[0] });
    } catch (error) {
        if (error.code === '23503') return res.status(404).json({ message: 'Workshop or resident not found' });
        console.error('Error enrolling resident:', error);
        res.status(500).json({ message: 'Failed to enroll resident' });
    }
});

// DELETE remove resident enrollment (past attendance is kept)
router.delete('/:id/enroll/:residentId', canWrite, async (req, res) => {
    const { id, residentId } = req.params;
    if (!isValidId(id) || !isValidId(residentId)) {
        return res.status(400).json({ message: 'Invalid workshop ID or resident ID' });
    }
    try {
        const result = await pool.query(`
            DELETE FROM workshop_enrollments WHERE workshop_id = $1 AND resident_id = $2
            RETURNING id`, [id, residentId]);
        if (result.rows.length === 0) return res.status(404).json({ message: 'Enrollment not found' });
        await audit(req, {
            action: 'WORKSHOP_UNENROLLED', entityType: 'workshop', entityId: Number(id), details: { residentId: Number(residentId) }
        });
        res.json({ message: 'Resident removed from workshop successfully' });
    } catch (error) {
        console.error('Error removing enrollment:', error);
        res.status(500).json({ message: 'Failed to remove enrollment' });
    }
});

module.exports = router;
