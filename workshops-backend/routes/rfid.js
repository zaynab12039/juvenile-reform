const express = require('express');
const router = express.Router();
const pool = require('../db');
const { requireAuth, requireRole } = require('../middleware/auth');
const { requireDevice } = require('../middleware/device');
const { syncScans } = require('./workshopActivity');

// For a card that is valid: does this scan count as attendance in the reader's workshop, and if not, why?
// status: RECORDED | NO_WORKSHOP (reader not assigned) | NOT_ENROLLED | NO_SESSION (none open today)
// This only CHECKS. The attendance itself is written by syncScans(), after the scan is saved in access_logs.
async function findWorkshopTarget(readerCode, residentId) {
    const found = await pool.query(`
        SELECT w.id, w.name,
               EXISTS (SELECT 1 FROM workshop_enrollments e
                       WHERE e.workshop_id = w.id AND e.resident_id = $2) AS enrolled,
               (SELECT s.id FROM workshop_sessions s
                WHERE s.workshop_id = w.id AND s.session_date = CURRENT_DATE AND s.status = 'OPEN'
                ORDER BY s.id DESC LIMIT 1) AS session_id
        FROM workshops w
        WHERE w.reader_code = $1
        ORDER BY w.id LIMIT 1`, [readerCode, residentId]);
    const workshop = found.rows[0];

    if (!workshop) return { status: 'NO_WORKSHOP', name: null };
    if (!workshop.enrolled) return { status: 'NOT_ENROLLED', name: workshop.name };
    if (!workshop.session_id) return { status: 'NO_SESSION', name: workshop.name };

    return { status: 'RECORDED', name: workshop.name, sessionId: workshop.session_id };
}

// Readers print UIDs in different ways ("32 D0 FA 06", "32:d0:fa:06"); cards are stored as "32D0FA06".
const normalizeUid = (uid) => uid.replace(/[\s:-]/g, '').toUpperCase();

// Cards and access history: administrator, supervisor and supervision staff.
const rfidStaff = [requireAuth, requireRole('ADMIN', 'SUPERVISOR', 'SUPERVISION')];

// A scan comes from an ESP32 reader (X-Device-Key) or from staff simulating one on the attendance sheet.
function scanAuth(req, res, next) {
    if (req.get('X-Device-Key')) return requireDevice('RFID_READER')(req, res, next);
    return requireAuth(req, res, () => requireRole('ADMIN', 'SUPERVISOR', 'TRAINER', 'SUPERVISION')(req, res, next));
}

// ==========================================
// 1. REGISTER AN RFID CARD
// POST /api/rfid/cards
// ==========================================

router.post('/cards', ...rfidStaff, async (req, res) => {
    try {
        const { uid, resident_id } = req.body;

        if (!uid || !resident_id) {
            return res.status(400).json({
                success: false,
                message: 'UID and resident_id are required.'
            });
        }

        const result = await pool.query(
            `INSERT INTO rfid_cards (uid, resident_id)
             VALUES ($1, $2)
             RETURNING *`,
            [normalizeUid(String(uid)), resident_id]
        );

        res.status(201).json({
            success: true,
            message: 'RFID card registered successfully.',
            card: result.rows[0]
        });

    } catch (error) {
        console.error('Register card error:', error);

        if (error.code === '23505') {
            return res.status(409).json({
                success: false,
                message: 'This card or resident already has an assigned card.'
            });
        }

        if (error.code === '23503') {
            return res.status(400).json({
                success: false,
                message: 'The specified resident does not exist.'
            });
        }

        res.status(500).json({
            success: false,
            message: 'Failed to register RFID card.'
        });
    }
});


// ==========================================
// 2. GET ALL RFID CARDS
// GET /api/rfid/cards
// ==========================================

router.get('/cards', ...rfidStaff, async (req, res) => {
    try {
        const result = await pool.query(
            `SELECT
                c.id,
                c.uid,
                c.resident_id,
                r.name AS resident_name,
                r.file_number,
                c.status,
                c.created_at
             FROM rfid_cards c
             JOIN residents r ON c.resident_id = r.id
             ORDER BY c.id DESC`
        );

        res.json({
            success: true,
            cards: result.rows
        });

    } catch (error) {
        console.error('Get cards error:', error);

        res.status(500).json({
            success: false,
            message: 'Failed to retrieve RFID cards.'
        });
    }
});


// ==========================================
// 3. UPDATE RFID CARD STATUS
// PATCH /api/rfid/cards/:id/status
// ==========================================

router.patch('/cards/:id/status', ...rfidStaff, async (req, res) => {
    try {
        const { status } = req.body;
        const { id } = req.params;

        if (!['ACTIVE', 'BLOCKED'].includes(status)) {
            return res.status(400).json({
                success: false,
                message: 'Status must be ACTIVE or BLOCKED.'
            });
        }

        const result = await pool.query(
            `UPDATE rfid_cards
             SET status = $1
             WHERE id = $2
             RETURNING *`,
            [status, id]
        );

        if (result.rows.length === 0) {
            return res.status(404).json({
                success: false,
                message: 'RFID card not found.'
            });
        }

        res.json({
            success: true,
            message: 'Card status updated successfully.',
            card: result.rows[0]
        });

    } catch (error) {
        console.error('Update card error:', error);

        res.status(500).json({
            success: false,
            message: 'Failed to update card status.'
        });
    }
});


// ==========================================
// 4. RECEIVE RFID SCAN FROM ESP32
// POST /api/rfid/scan
// ==========================================
// Order matters:
//   1. decide the result (card valid? then: enrolled + session open today?)
//   2. save the scan in access_logs (every scan, denied ones too)
//   3. only if it counts, let syncScans() turn the saved scans into entry / exit times
// A valid card that does not count for the workshop is saved as DENIED with the reason
// (NOT_ENROLLED, NO_SESSION, NO_WORKSHOP), so the access history shows why nothing was recorded.

router.post('/scan', scanAuth, async (req, res) => {
    try {
        const { uid, reader_code } = req.body;

        if (
            typeof uid !== 'string' ||
            !uid.trim() ||
            typeof reader_code !== 'string' ||
            !reader_code.trim()
        ) {
            return res.status(400).json({
                success: false,
                message: 'UID and reader_code are required.'
            });
        }

        const cleanUID = normalizeUid(uid);
        const cleanReaderCode = reader_code.trim();

        // A reader can only report scans for itself.
        if (req.device && req.device.reader_code !== cleanReaderCode) {
            return res.status(403).json({
                success: false,
                message: 'This device cannot report scans for another reader.'
            });
        }

        // Find the RFID reader
        const readerResult = await pool.query(
            `SELECT id FROM iot_devices
             WHERE reader_code = $1`,
            [cleanReaderCode]
        );

        const reader = readerResult.rows[0];

        // Find the RFID card
        const cardResult = await pool.query(
            `SELECT id, resident_id, status
             FROM rfid_cards
             WHERE uid = $1`,
            [cleanUID]
        );

        const card = cardResult.rows[0];

        // 1a. Is the card itself valid?
        let accessResult = 'DENIED';
        let reason = 'UNKNOWN_CARD';

        if (!reader) {
            reason = 'UNKNOWN_READER';
        } else if (!card) {
            reason = 'UNKNOWN_CARD';
        } else if (card.status === 'BLOCKED') {
            reason = 'CARD_BLOCKED';
        } else if (card.status === 'ACTIVE') {
            accessResult = 'GRANTED';
            reason = 'AUTHORIZED';
        }

        // 1b. A valid card only counts if the resident is enrolled and a session is open today.
        let workshop = null;
        if (accessResult === 'GRANTED') {
            workshop = await findWorkshopTarget(cleanReaderCode, card.resident_id);
            if (workshop.status !== 'RECORDED') {
                accessResult = 'DENIED';
                reason = workshop.status; // NOT_ENROLLED | NO_SESSION | NO_WORKSHOP
            }
        }

        // Mark a recognized reader as online
        if (reader) {
            await pool.query(
                `UPDATE iot_devices
                 SET status = 'ONLINE'
                 WHERE id = $1`,
                [reader.id]
            );
        }

        // 2. Save every scan, including denied attempts
        const logResult = await pool.query(
            `INSERT INTO access_logs (
                uid,
                reader_id,
                reader_code,
                card_id,
                resident_id,
                access_result,
                reason
            )
            VALUES ($1, $2, $3, $4, $5, $6, $7)
            RETURNING *`,
            [
                cleanUID,
                reader ? reader.id : null,
                cleanReaderCode,
                card ? card.id : null,
                card ? card.resident_id : null,
                accessResult,
                reason
            ]
        );

        // 3. Now that the scan is saved, update the attendance sheet of the open session.
        if (workshop && workshop.status === 'RECORDED') {
            await syncScans(workshop.sessionId);
        }

        res.json({
            success: true,
            access: accessResult,
            reason: reason,
            workshop,
            log: logResult.rows[0]
        });

    } catch (error) {
        console.error('RFID scan error:', error);

        res.status(500).json({
            success: false,
            message: 'Failed to process RFID scan.'
        });
    }
});


// ==========================================
// 5. GET RFID ACCESS HISTORY
// GET /api/rfid/access-logs
// ==========================================

router.get('/access-logs', ...rfidStaff, async (req, res) => {
    try {
        const result = await pool.query(
            `SELECT
                a.id,
                a.uid,
                a.reader_code,
                a.access_result,
                a.reason,
                a.scanned_at,
                r.name AS resident_name,
                d.device_name
             FROM access_logs a
             LEFT JOIN residents r ON a.resident_id = r.id
             LEFT JOIN iot_devices d ON a.reader_id = d.id
             ORDER BY a.scanned_at DESC
             LIMIT 100`
        );

        res.json({
            success: true,
            logs: result.rows
        });

    } catch (error) {
        console.error('Get access logs error:', error);

        res.status(500).json({
            success: false,
            message: 'Failed to retrieve access logs.'
        });
    }
});


// ==========================================
// 6. GET RESIDENTS FOR RFID CARD REGISTRATION
// GET /api/rfid/residents
// ==========================================

router.get('/residents', ...rfidStaff, async (req, res) => {
    try {
        const result = await pool.query(
            `SELECT id, name, file_number
             FROM residents
             ORDER BY name ASC`
        );

        res.json({
            success: true,
            residents: result.rows
        });

    } catch (error) {
        console.error('Get residents error:', error);

        res.status(500).json({
            success: false,
            message: 'Failed to retrieve residents.'
        });
    }
});


module.exports = router;