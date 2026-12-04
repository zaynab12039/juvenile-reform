
const express = require('express');
const router = express.Router();
const pool = require('../db');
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
            RETURNING *
        `, [reader_code, device_name, readerStatus]);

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
            RETURNING *
        `, [status, readerCode]);

        if (result.rows.length === 0) {
            return res.status(404).json({
                message: 'RFID reader not found'
            });
        }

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


// GET all workshops
router.get('/', canRead, async (req, res) => {
    try {
        const result = await pool.query(`
            SELECT
                w.id,
                w.name,
                w.schedule,
                w.trainer,
                w.room,
                w.reader_code AS reader,
                COUNT(e.resident_id)::INTEGER AS enrolled
            FROM workshops w
            LEFT JOIN workshop_enrollments e
                ON w.id = e.workshop_id
            GROUP BY w.id
            ORDER BY w.id ASC
        `);

        res.json(result.rows);

    } catch (error) {
        console.error('Error fetching workshops:', error);
        res.status(500).json({
            message: 'Failed to retrieve workshops'
        });
    }
});

// GET one workshop by ID
router.get('/:id', canRead, async (req, res) => {
    const { id } = req.params;

    if (!isValidId(id)) {
        return res.status(400).json({
            message: 'Invalid workshop ID'
        });
    }

    try {
        const result = await pool.query(`
            SELECT
                w.id,
                w.name,
                w.schedule,
                w.trainer,
                w.room,
                w.reader_code AS reader,
                COUNT(e.resident_id)::INTEGER AS enrolled
            FROM workshops w
            LEFT JOIN workshop_enrollments e
                ON w.id = e.workshop_id
            WHERE w.id = $1
            GROUP BY w.id
        `, [id]);

        if (result.rows.length === 0) {
            return res.status(404).json({
                message: 'Workshop not found'
            });
        }

        res.json(result.rows[0]);

    } catch (error) {
        console.error('Error fetching workshop:', error);
        res.status(500).json({
            message: 'Failed to retrieve workshop'
        });
    }
});

// POST create a workshop
router.post('/', canWrite, async (req, res) => {
    const { name, schedule, trainer, room, reader_code } = req.body;

    if (!name || !schedule || !trainer || !room || !reader_code) {
        return res.status(400).json({
            message: 'All workshop fields are required'
        });
    }

    try {
        const result = await pool.query(`
            INSERT INTO workshops
                (name, schedule, trainer, room, reader_code)
            VALUES ($1, $2, $3, $4, $5)
            RETURNING
                id, name, schedule, trainer, room,
                reader_code AS reader
        `, [name, schedule, trainer, room, reader_code]);

        res.status(201).json({
            message: 'Workshop created successfully',
            workshop: {
                ...result.rows[0],
                enrolled: 0
            }
        });

    } catch (error) {
        console.error('Error creating workshop:', error);

        if (error.code === '23503') {
            return res.status(400).json({
                message: 'The selected RFID reader does not exist'
            });
        }

        res.status(500).json({
            message: 'Failed to create workshop'
        });
    }
});

// PUT update a workshop
router.put('/:id', canWrite, async (req, res) => {
    const { id } = req.params;
    const { name, schedule, trainer, room, reader_code } = req.body;

    if (!isValidId(id)) {
        return res.status(400).json({
            message: 'Invalid workshop ID'
        });
    }

    if (!name || !schedule || !trainer || !room || !reader_code) {
        return res.status(400).json({
            message: 'All workshop fields are required'
        });
    }

    try {
        const result = await pool.query(`
            UPDATE workshops
            SET
                name = $1,
                schedule = $2,
                trainer = $3,
                room = $4,
                reader_code = $5
            WHERE id = $6
            RETURNING
                id, name, schedule, trainer, room,
                reader_code AS reader
        `, [name, schedule, trainer, room, reader_code, id]);

        if (result.rows.length === 0) {
            return res.status(404).json({
                message: 'Workshop not found'
            });
        }

        res.json({
            message: 'Workshop updated successfully',
            workshop: result.rows[0]
        });

    } catch (error) {
        console.error('Error updating workshop:', error);

        if (error.code === '23503') {
            return res.status(400).json({
                message: 'The selected RFID reader does not exist'
            });
        }

        res.status(500).json({
            message: 'Failed to update workshop'
        });
    }
});

// DELETE a workshop
router.delete('/:id', canWrite, async (req, res) => {
    const { id } = req.params;

    if (!isValidId(id)) {
        return res.status(400).json({
            message: 'Invalid workshop ID'
        });
    }

    try {
        const existing = await pool.query(
            'SELECT id FROM workshops WHERE id = $1',
            [id]
        );

        if (existing.rows.length === 0) {
            return res.status(404).json({
                message: 'Workshop not found'
            });
        }

        const enrollment = await pool.query(
            'SELECT 1 FROM workshop_enrollments WHERE workshop_id = $1 LIMIT 1',
            [id]
        );

        if (enrollment.rows.length > 0) {
            return res.status(409).json({
                message: 'Cannot delete a workshop with enrolled residents'
            });
        }

        await pool.query(
            'DELETE FROM workshops WHERE id = $1',
            [id]
        );

        res.json({
            message: 'Workshop deleted successfully'
        });

    } catch (error) {
        console.error('Error deleting workshop:', error);
        res.status(500).json({
            message: 'Failed to delete workshop'
        });
    }
});

// POST enroll a resident
router.post('/:id/enroll', canWrite, async (req, res) => {
    const { id } = req.params;
    const { resident_id } = req.body;

    if (!isValidId(id) || !isValidId(resident_id)) {
        return res.status(400).json({
            message: 'Valid workshop ID and resident ID are required'
        });
    }

    try {
        const result = await pool.query(`
            INSERT INTO workshop_enrollments
                (workshop_id, resident_id)
            VALUES ($1, $2)
            ON CONFLICT (workshop_id, resident_id) DO NOTHING
            RETURNING id, workshop_id, resident_id, enrolled_at
        `, [id, resident_id]);

        if (result.rows.length === 0) {
            return res.status(409).json({
                message: 'Resident is already enrolled in this workshop'
            });
        }

        res.status(201).json({
            message: 'Resident enrolled successfully',
            enrollment: result.rows[0]
        });

    } catch (error) {
        console.error('Error enrolling resident:', error);

        if (error.code === '23503') {
            return res.status(404).json({
                message: 'Workshop or resident not found'
            });
        }

        res.status(500).json({
            message: 'Failed to enroll resident'
        });
    }
});

// DELETE remove resident enrollment
router.delete('/:id/enroll/:residentId', canWrite, async (req, res) => {
    const { id, residentId } = req.params;

    if (!isValidId(id) || !isValidId(residentId)) {
        return res.status(400).json({
            message: 'Invalid workshop ID or resident ID'
        });
    }

    try {
        const result = await pool.query(`
            DELETE FROM workshop_enrollments
            WHERE workshop_id = $1 AND resident_id = $2
            RETURNING id
        `, [id, residentId]);

        if (result.rows.length === 0) {
            return res.status(404).json({
                message: 'Enrollment not found'
            });
        }

        res.json({
            message: 'Resident removed from workshop successfully'
        });

    } catch (error) {
        console.error('Error removing enrollment:', error);
        res.status(500).json({
            message: 'Failed to remove enrollment'
        });
    }
});

module.exports = router;
