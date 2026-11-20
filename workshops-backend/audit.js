const pool = require('./db');

// Writes one row to audit_logs. Never throws: a failed log must not break the request.
async function audit(req, { userId = null, role = null, action, entityType = null, entityId = null, details = null }) {
    try {
        await pool.query(
            `INSERT INTO audit_logs (user_id, role, action, entity_type, entity_id, details, ip)
             VALUES ($1, $2, $3, $4, $5, $6, $7)`,
            [
                userId ?? req.user?.id ?? null,
                role ?? req.user?.role ?? null,
                action,
                entityType,
                entityId,
                details ? JSON.stringify(details) : null,
                req.ip
            ]
        );
    } catch (error) {
        console.error('Audit log error:', error.message);
    }
}

module.exports = audit;
