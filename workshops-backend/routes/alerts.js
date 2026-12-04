// Emergency alerts (FR-15, FR-16, FR-17, US-13 to US-16).
//
//   GET   /api/alerts?status=active|closed|all   list (watchers: medical, supervisor, supervision, admin)
//   GET   /api/alerts/stream                      live events (Server-Sent Events)
//   POST  /api/alerts                             { type, severity, location, residentId?, description? }  any staff
//   POST  /api/alerts/:id/acknowledge             medical, supervisor, admin
//   POST  /api/alerts/:id/close                   { notes }  medical, supervisor, admin
//   POST  /api/alerts/device                      IoT device, header X-Device-Key  { type, value?, location? }
//
// Who is told: the infirmary (MEDICAL) and the supervisor at once. An alert still OPEN
// after 2 minutes is escalated (level 1); after 4 minutes it goes to the backup,
// the administrator (level 2). Every step is written to audit_logs.

const crypto = require('crypto');
const express = require('express');
const pool = require('../db');
const audit = require('../audit');
const { requireAuth, requireRole } = require('../middleware/auth');

const router = express.Router();

const TYPES = ['MEDICAL', 'FIGHT', 'SELF_HARM', 'ESCAPE', 'FIRE', 'SMOKE', 'TEMPERATURE', 'PANIC', 'OTHER'];
const SEVERITIES = ['LOW', 'MEDIUM', 'HIGH', 'CRITICAL'];
const WATCHERS = ['MEDICAL', 'SUPERVISOR', 'SUPERVISION', 'ADMIN'];
const RESPONDERS = ['MEDICAL', 'SUPERVISOR', 'ADMIN'];
const DEVICE_TYPES = { PANIC: 'PANIC_BUTTON', SMOKE: 'ENV_SENSOR', TEMPERATURE: 'ENV_SENSOR' };
const ESCALATE_AFTER_S = 120; // FR-17: 2 minutes without acknowledgement

class BadRequest extends Error {}

const SELECT_ALERTS = `
    SELECT a.id, a.type, a.severity, a.location, a.description, a.source, a.status,
           a.escalation_level AS "escalationLevel", a.escalated_at AS "escalatedAt",
           a.raised_at AS "raisedAt", a.acknowledged_at AS "acknowledgedAt",
           a.closed_at AS "closedAt", a.close_notes AS "closeNotes",
           a.resident_id AS "residentId", r.name AS "residentName", r.file_number AS "fileNumber",
           d.device_name AS "deviceName",
           ur.name AS "raisedBy", ua.name AS "acknowledgedBy", uc.name AS "closedBy"
    FROM alerts a
    LEFT JOIN residents r   ON r.id = a.resident_id
    LEFT JOIN iot_devices d ON d.id = a.device_id
    LEFT JOIN users ur      ON ur.id = a.raised_by
    LEFT JOIN users ua      ON ua.id = a.acknowledged_by
    LEFT JOIN users uc      ON uc.id = a.closed_by`;

async function findAlert(id) {
    const result = await pool.query(`${SELECT_ALERTS} WHERE a.id = $1`, [id]);
    return result.rows[0] || null;
}

function text(value, field, { max, required = false } = {}) {
    if (value === undefined || value === null || (typeof value === 'string' && !value.trim())) {
        if (required) throw new BadRequest(`${field} is required.`);
        return null;
    }
    if (typeof value !== 'string') throw new BadRequest(`${field} must be text.`);
    const trimmed = value.trim();
    if (trimmed.length > max) throw new BadRequest(`${field} is too long (${max} characters at most).`);
    return trimmed;
}

function oneOf(value, list, field) {
    if (!list.includes(value)) throw new BadRequest(`${field} must be one of: ${list.join(', ')}.`);
    return value;
}

// ---- Live stream ---------------------------------------------------------
// Each connected dashboard keeps one open response; events are pushed to all of them.

const clients = new Set();

function broadcast(event, alert) {
    const payload = `event: ${event}\ndata: ${JSON.stringify(alert)}\n\n`;
    for (const res of clients) res.write(payload);
}

router.get('/stream', requireAuth, requireRole(...WATCHERS), (req, res) => {
    res.set({
        'Content-Type': 'text/event-stream',
        'Cache-Control': 'no-cache, no-transform',
        Connection: 'keep-alive',
        'X-Accel-Buffering': 'no'
    });
    res.flushHeaders();
    res.write('event: ready\ndata: {}\n\n');
    clients.add(res);
    // A comment line every 20 s keeps proxies from closing an idle connection.
    const ping = setInterval(() => res.write(': ping\n\n'), 20000);
    req.on('close', () => {
        clearInterval(ping);
        clients.delete(res);
    });
});

// ---- Escalation ----------------------------------------------------------

async function escalate() {
    try {
        const result = await pool.query(
            `UPDATE alerts
             SET escalation_level = CASE WHEN NOW() - raised_at >= make_interval(secs => $1::int * 2) THEN 2 ELSE 1 END,
                 escalated_at = NOW()
             WHERE status = 'OPEN'
               AND ((escalation_level = 0 AND NOW() - raised_at >= make_interval(secs => $1::int))
                 OR (escalation_level = 1 AND NOW() - raised_at >= make_interval(secs => $1::int * 2)))
             RETURNING id, escalation_level`,
            [ESCALATE_AFTER_S]
        );
        for (const row of result.rows) {
            const alert = await findAlert(row.id);
            broadcast('escalated', alert);
            await audit({ ip: null }, {
                action: row.escalation_level === 2 ? 'ALERT_ESCALATED_BACKUP' : 'ALERT_ESCALATED',
                entityType: 'alert',
                entityId: row.id
            });
        }
    } catch (error) {
        console.error('Alert escalation error:', error.message);
    }
}

setInterval(escalate, 15000).unref();

// ---- Device (ESP32 panic button, smoke and temperature sensors) ----------

const hashKey = (key) => crypto.createHash('sha256').update(key).digest('hex');

router.post('/device', async (req, res) => {
    const key = req.get('X-Device-Key') || '';
    if (!key) return res.status(401).json({ message: 'Device key required.' });
    try {
        const found = await pool.query('SELECT * FROM iot_devices WHERE api_key_hash = $1', [hashKey(key)]);
        const device = found.rows[0];
        if (!device) return res.status(401).json({ message: 'Unknown device key.' });

        const type = oneOf(req.body?.type, Object.keys(DEVICE_TYPES), 'type');
        if (DEVICE_TYPES[type] !== device.device_type) {
            throw new BadRequest(`This device cannot raise a ${type} alert.`);
        }
        const value = req.body?.value;
        if (value !== undefined && typeof value !== 'number') throw new BadRequest('value must be a number.');
        const location = text(req.body?.location, 'location', { max: 150 }) || device.location || device.device_name;
        const severity = type === 'TEMPERATURE' && typeof value === 'number' && value < 60 ? 'HIGH' : 'CRITICAL';
        const description = type === 'TEMPERATURE' && typeof value === 'number'
            ? `Temperature ${value} °C reported by ${device.device_name}`
            : `Raised by ${device.device_name}`;

        await pool.query('UPDATE iot_devices SET status = $2, last_seen_at = NOW() WHERE id = $1', [device.id, 'ONLINE']);

        // The same device sending the same type again while one is still open does not create a second alert.
        const open = await pool.query(
            `SELECT id FROM alerts WHERE device_id = $1 AND type = $2 AND status <> 'CLOSED' LIMIT 1`,
            [device.id, type]
        );
        if (open.rows[0]) return res.json({ alert: await findAlert(open.rows[0].id), duplicate: true });

        const inserted = await pool.query(
            `INSERT INTO alerts (type, severity, location, description, source, device_id)
             VALUES ($1, $2, $3, $4, 'DEVICE', $5) RETURNING id`,
            [type, severity, location, description, device.id]
        );
        const alert = await findAlert(inserted.rows[0].id);
        broadcast('raised', alert);
        await audit(req, { action: 'ALERT_RAISED', entityType: 'alert', entityId: alert.id, details: { source: 'DEVICE', device: device.reader_code, type } });
        return res.status(201).json({ alert });
    } catch (error) {
        if (error instanceof BadRequest) return res.status(400).json({ message: error.message });
        console.error('Device alert error:', error);
        return res.status(500).json({ message: 'Could not raise the alert.' });
    }
});

// ---- Staff ---------------------------------------------------------------

router.use(requireAuth);

router.get('/', requireRole(...WATCHERS), async (req, res) => {
    const status = req.query.status || 'active';
    const where = {
        active: "WHERE a.status <> 'CLOSED' ORDER BY a.raised_at DESC",
        closed: "WHERE a.status = 'CLOSED' ORDER BY a.closed_at DESC LIMIT 100",
        all: 'ORDER BY a.raised_at DESC LIMIT 200'
    }[status];
    if (!where) return res.status(400).json({ message: 'status must be active, closed or all.' });
    try {
        const result = await pool.query(`${SELECT_ALERTS} ${where}`);
        return res.json({ alerts: result.rows });
    } catch (error) {
        console.error('Alerts list error:', error);
        return res.status(500).json({ message: 'Could not load the alerts.' });
    }
});

// Any signed-in staff member can raise an alert (US-13: the on-duty officer). Not families.
const STAFF = ['ADMIN', 'SUPERVISOR', 'MEDICAL', 'EDUCATOR', 'TRAINER', 'SOCIAL_WORKER', 'SUPERVISION'];
router.post('/', requireRole(...STAFF), async (req, res) => {
    try {
        const type = oneOf(req.body?.type, TYPES, 'type');
        const severity = oneOf(req.body?.severity, SEVERITIES, 'severity');
        const location = text(req.body?.location, 'Location', { max: 150, required: true });
        const description = text(req.body?.description, 'Description', { max: 1000 });
        let residentId = null;
        if (req.body?.residentId !== undefined && req.body?.residentId !== null && req.body?.residentId !== '') {
            residentId = Number(req.body.residentId);
            if (!Number.isInteger(residentId) || residentId <= 0) throw new BadRequest('residentId is not valid.');
            const exists = await pool.query('SELECT 1 FROM residents WHERE id = $1', [residentId]);
            if (!exists.rows[0]) throw new BadRequest('This resident does not exist.');
        }

        const inserted = await pool.query(
            `INSERT INTO alerts (type, severity, location, resident_id, description, raised_by)
             VALUES ($1, $2, $3, $4, $5, $6) RETURNING id`,
            [type, severity, location, residentId, description, req.user.id]
        );
        const alert = await findAlert(inserted.rows[0].id);
        broadcast('raised', alert);
        await audit(req, { action: 'ALERT_RAISED', entityType: 'alert', entityId: alert.id, details: { type, severity } });
        return res.status(201).json({ alert });
    } catch (error) {
        if (error instanceof BadRequest) return res.status(400).json({ message: error.message });
        console.error('Raise alert error:', error);
        return res.status(500).json({ message: 'Could not raise the alert.' });
    }
});

router.post('/:id/acknowledge', requireRole(...RESPONDERS), async (req, res) => {
    const id = Number(req.params.id);
    if (!Number.isInteger(id) || id <= 0) return res.status(400).json({ message: 'Invalid alert.' });
    try {
        const updated = await pool.query(
            `UPDATE alerts SET status = 'ACKNOWLEDGED', acknowledged_by = $2, acknowledged_at = NOW()
             WHERE id = $1 AND status = 'OPEN' RETURNING id`,
            [id, req.user.id]
        );
        if (!updated.rows[0]) {
            const current = await findAlert(id);
            if (!current) return res.status(404).json({ message: 'Alert not found.' });
            return res.status(409).json({ message: 'This alert was already acknowledged.', alert: current });
        }
        const alert = await findAlert(id);
        broadcast('acknowledged', alert);
        await audit(req, { action: 'ALERT_ACKNOWLEDGED', entityType: 'alert', entityId: id });
        return res.json({ alert });
    } catch (error) {
        console.error('Acknowledge alert error:', error);
        return res.status(500).json({ message: 'Could not acknowledge the alert.' });
    }
});

router.post('/:id/close', requireRole(...RESPONDERS), async (req, res) => {
    const id = Number(req.params.id);
    if (!Number.isInteger(id) || id <= 0) return res.status(400).json({ message: 'Invalid alert.' });
    try {
        const notes = text(req.body?.notes, 'Closing notes', { max: 2000, required: true });
        const updated = await pool.query(
            `UPDATE alerts
             SET status = 'CLOSED', closed_by = $2, closed_at = NOW(), close_notes = $3,
                 acknowledged_by = COALESCE(acknowledged_by, $2),
                 acknowledged_at = COALESCE(acknowledged_at, NOW())
             WHERE id = $1 AND status <> 'CLOSED' RETURNING id`,
            [id, req.user.id, notes]
        );
        if (!updated.rows[0]) {
            const current = await findAlert(id);
            if (!current) return res.status(404).json({ message: 'Alert not found.' });
            return res.status(409).json({ message: 'This alert is already closed.', alert: current });
        }
        const alert = await findAlert(id);
        broadcast('closed', alert);
        await audit(req, { action: 'ALERT_CLOSED', entityType: 'alert', entityId: id });
        return res.json({ alert });
    } catch (error) {
        if (error instanceof BadRequest) return res.status(400).json({ message: error.message });
        console.error('Close alert error:', error);
        return res.status(500).json({ message: 'Could not close the alert.' });
    }
});

module.exports = router;
