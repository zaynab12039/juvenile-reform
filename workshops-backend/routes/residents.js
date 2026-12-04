
const express = require('express');
const router = express.Router();
const pool = require('../db');
const audit = require('../audit');
const { requireAuth, requireRole } = require('../middleware/auth');

// Every staff role reads the list (alerts, reports, family access use it); guardians never do.
// Only the administrator and the supervisor create or edit a record.
const STAFF = ['ADMIN', 'SUPERVISOR', 'MEDICAL', 'EDUCATOR', 'TRAINER', 'SOCIAL_WORKER', 'SUPERVISION'];
router.use(requireAuth);
const canRead = requireRole(...STAFF);
const canWrite = requireRole('ADMIN', 'SUPERVISOR');

// Validate a positive integer ID.
const isValidId = (id) =>
    Number.isInteger(Number(id)) && Number(id) > 0;

// Validate and remove duplicate workshop IDs.
const getWorkshopIds = (ids) => {
    if (ids === undefined) return [];

    if (!Array.isArray(ids)) {
        throw new Error('Workshop IDs must be an array');
    }

    if (!ids.every(isValidId)) {
        throw new Error('Invalid workshop ID');
    }

    return [...new Set(ids.map(Number))];
};

// Check that all selected workshops exist.
async function validateWorkshops(client, workshopIds) {
    if (workshopIds.length === 0) return;

    const result = await client.query(
        `SELECT id
         FROM workshops
         WHERE id = ANY($1::INTEGER[])`,
        [workshopIds]
    );

    if (result.rows.length !== workshopIds.length) {
        throw new Error('One or more selected workshops do not exist');
    }
}

// Get all residents, including their workshop IDs.
router.get('/', canRead, async (req, res) => {
    try {
        const result = await pool.query(`
            SELECT
                r.*,
                COALESCE(
                    ARRAY_AGG(e.workshop_id)
                    FILTER (WHERE e.workshop_id IS NOT NULL),
                    ARRAY[]::INTEGER[]
                ) AS workshop_ids
            FROM residents r
            LEFT JOIN workshop_enrollments e
                ON e.resident_id = r.id
            GROUP BY r.id
            ORDER BY r.id ASC
        `);

        res.json({
            success: true,
            data: result.rows
        });
    } catch (error) {
        console.error('Get residents error:', error.message);

        res.status(500).json({
            success: false,
            message: 'Failed to retrieve residents'
        });
    }
});

// Get one resident, including assigned workshops.
router.get('/:id', canRead, async (req, res) => {
    try {
        const { id } = req.params;

        if (!/^[1-9]\d*$/.test(id)) {
            return res.status(400).json({
                success: false,
                message: 'Invalid resident ID'
            });
        }

        const result = await pool.query(`
            SELECT
                r.*,
                COALESCE(
                    ARRAY_AGG(e.workshop_id)
                    FILTER (WHERE e.workshop_id IS NOT NULL),
                    ARRAY[]::INTEGER[]
                ) AS workshop_ids
            FROM residents r
            LEFT JOIN workshop_enrollments e
                ON e.resident_id = r.id
            WHERE r.id = $1
            GROUP BY r.id
        `, [id]);

        if (result.rows.length === 0) {
            return res.status(404).json({
                success: false,
                message: 'Resident not found'
            });
        }

        res.json({
            success: true,
            data: result.rows[0]
        });
    } catch (error) {
        console.error('Get resident error:', error.message);

        res.status(500).json({
            success: false,
            message: 'Failed to retrieve resident'
        });
    }
});

// Create resident and assign selected workshops.
router.post('/', canWrite, async (req, res) => {
    let client;

    try {
        const {
            name,
            department,
            birth_date,
            admitted_at,
            educator,
            social_worker,
            status
        } = req.body;

        if (!name || !name.trim()) {
            return res.status(400).json({
                success: false,
                message: 'Resident name is required'
            });
        }

        const workshopIds = getWorkshopIds(req.body.workshop_ids);

        client = await pool.connect();
        await client.query('BEGIN');

        // Prevent duplicate file-number generation.
        await client.query(
            'SELECT pg_advisory_xact_lock(5000, 1)'
        );

        const year = new Date().getFullYear();

        const numberResult = await client.query(
            `SELECT COALESCE(
                MAX(
                    CAST(
                        substring(file_number FROM $1)
                        AS INTEGER
                    )
                ), 0
            ) AS highest
            FROM residents
            WHERE file_number ~ $2`,
            [
                `^R-${year}-([0-9]+)$`,
                `^R-${year}-[0-9]+$`
            ]
        );

        const nextNumber =
            Number(numberResult.rows[0].highest) + 1;

        const fileNumber =
            `R-${year}-${String(nextNumber).padStart(3, '0')}`;

        const initials = name
            .trim()
            .split(/\s+/)
            .map(part => part[0])
            .join('')
            .toUpperCase()
            .slice(0, 3);

        const result = await client.query(
            `INSERT INTO residents (
                name,
                file_number,
                initials,
                department,
                birth_date,
                admitted_at,
                educator,
                social_worker,
                workshop,
                status
            )
            VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10)
            RETURNING *`,
            [
                name.trim(),
                fileNumber,
                initials,
                department || null,
                birth_date || null,
                admitted_at || null,
                educator || null,
                social_worker || null,
                null,
                status || 'Active'
            ]
        );

        const resident = result.rows[0];

        await validateWorkshops(client, workshopIds);

        for (const workshopId of workshopIds) {
            await client.query(
                `INSERT INTO workshop_enrollments
                    (workshop_id, resident_id)
                 VALUES ($1, $2)
                 ON CONFLICT (workshop_id, resident_id) DO NOTHING`,
                [workshopId, resident.id]
            );
        }

        await client.query('COMMIT');
        await audit(req, { action: 'RESIDENT_CREATED', entityType: 'resident', entityId: resident.id, details: { workshops: workshopIds.join(',') } });

        res.status(201).json({
            success: true,
            message: 'Resident created successfully',
            data: {
                ...resident,
                workshop_ids: workshopIds
            }
        });

    } catch (error) {
        if (client) {
            await client.query('ROLLBACK');
        }

        console.error('Create resident error:', error.message);

        const status = error.message.includes('Workshop')
            ? 400
            : 500;

        res.status(status).json({
            success: false,
            message: error.message.includes('Workshop')
                ? error.message
                : 'Failed to create resident'
        });
    } finally {
        if (client) client.release();
    }
});

// Update resident and synchronize workshop assignments.
router.put('/:id', canWrite, async (req, res) => {
    let client;

    try {
        const { id } = req.params;

        if (!/^[1-9]\d*$/.test(id)) {
            return res.status(400).json({
                success: false,
                message: 'Invalid resident ID'
            });
        }

        const {
            name,
            department,
            birth_date,
            admitted_at,
            educator,
            social_worker,
            status
        } = req.body;

        if (!name || !name.trim()) {
            return res.status(400).json({
                success: false,
                message: 'Resident name is required'
            });
        }

        const workshopIds = getWorkshopIds(req.body.workshop_ids);

        const initials = name
            .trim()
            .split(/\s+/)
            .map(part => part[0])
            .join('')
            .toUpperCase()
            .slice(0, 3);

        client = await pool.connect();
        await client.query('BEGIN');

        const result = await client.query(
            `UPDATE residents
             SET name = $1,
                 initials = $2,
                 department = $3,
                 birth_date = $4,
                 admitted_at = $5,
                 educator = $6,
                 social_worker = $7,
                 workshop = NULL,
                 status = $8
             WHERE id = $9
             RETURNING *`,
            [
                name.trim(),
                initials,
                department || null,
                birth_date || null,
                admitted_at || null,
                educator || null,
                social_worker || null,
                status || 'Active',
                id
            ]
        );

        if (result.rows.length === 0) {
            await client.query('ROLLBACK');

            return res.status(404).json({
                success: false,
                message: 'Resident not found'
            });
        }

        await validateWorkshops(client, workshopIds);

        // Remove previous assignments.
        await client.query(
            `DELETE FROM workshop_enrollments
             WHERE resident_id = $1`,
            [id]
        );

        // Insert the newly selected assignments.
        for (const workshopId of workshopIds) {
            await client.query(
                `INSERT INTO workshop_enrollments
                    (workshop_id, resident_id)
                 VALUES ($1, $2)`,
                [workshopId, id]
            );
        }

        await client.query('COMMIT');
        await audit(req, { action: 'RESIDENT_UPDATED', entityType: 'resident', entityId: Number(id), details: { workshops: workshopIds.join(',') } });

        res.json({
            success: true,
            message: 'Resident updated successfully',
            data: {
                ...result.rows[0],
                workshop_ids: workshopIds
            }
        });

    } catch (error) {
        if (client) {
            await client.query('ROLLBACK');
        }

        console.error('Update resident error:', error.message);

        const status = error.message.includes('Workshop')
            ? 400
            : 500;

        res.status(status).json({
            success: false,
            message: error.message.includes('Workshop')
                ? error.message
                : 'Failed to update resident'
        });
    } finally {
        if (client) client.release();
    }
});

module.exports = router;
