// Departments and staff accounts (FR-05, US-02, US-03): administrator and supervisor.
// The supervisor cannot create, change or promote to a system administrator account.
// Accounts are disabled, never deleted, so the audit history stays complete.
//
//   GET    /api/departments
//   POST   /api/departments                 { name, type, description?, managerId? }
//   PUT    /api/departments/:id             same body
//   DELETE /api/departments/:id             only when nobody is assigned to it
//
//   GET    /api/staff
//   POST   /api/staff                       { name, email, role, departmentId?, mfaRequired? } -> { staff, inviteUrl }
//   PUT    /api/staff/:id                   { name, email, role, departmentId?, mfaRequired? }
//   PATCH  /api/staff/:id/active            { active }
//   POST   /api/staff/:id/invite            new one-time link to choose a password -> { inviteUrl }
//   POST   /api/staff/:id/reset-mfa         the person sets up the authenticator app again
//
// The invitation link is shown once to the person who created the account (email delivery is
// simulated in this project). Only its sha256 is stored; the person sets the password at /welcome.

const crypto = require('crypto');
const express = require('express');
const bcrypt = require('bcryptjs');
const pool = require('../db');
const audit = require('../audit');
const { requireAuth, requireRole } = require('../middleware/auth');

const STAFF_ROLES = ['ADMIN', 'SUPERVISOR', 'MEDICAL', 'EDUCATOR', 'TRAINER', 'SOCIAL_WORKER', 'SUPERVISION'];
// Roles that see sensitive data always need the authenticator app.
const MFA_ROLES = ['ADMIN', 'SUPERVISOR', 'MEDICAL'];
const DEPARTMENT_TYPES = ['ADMINISTRATION', 'EDUCATION', 'WORKSHOP', 'INFIRMARY', 'SOCIAL', 'SUPERVISION', 'RESTAURANT'];
const INVITE_HOURS = 72;

class BadRequest extends Error {
    constructor(message, status = 400) {
        super(message);
        this.status = status;
    }
}

const text = (value, field, { max, required = false } = {}) => {
    if (value === undefined || value === null || value === '') {
        if (required) throw new BadRequest(`${field} is required.`);
        return null;
    }
    if (typeof value !== 'string') throw new BadRequest(`${field} must be text.`);
    const trimmed = value.trim();
    if (required && !trimmed) throw new BadRequest(`${field} is required.`);
    if (trimmed.length > max) throw new BadRequest(`${field} is too long (${max} characters at most).`);
    return trimmed || null;
};

const optionalId = (value, field) => {
    if (value === undefined || value === null || value === '') return null;
    const id = Number(value);
    if (!Number.isInteger(id) || id <= 0) throw new BadRequest(`Invalid ${field}.`);
    return id;
};

const paramId = (req) => {
    const id = Number(req.params.id);
    if (!Number.isInteger(id) || id <= 0) throw new BadRequest('Invalid id.');
    return id;
};

const handle = (fn) => async (req, res) => {
    try {
        await fn(req, res);
    } catch (error) {
        if (error instanceof BadRequest) return res.status(error.status).json({ message: error.message });
        if (error.code === '23505') return res.status(409).json({ message: 'This name or email is already used.' });
        console.error('Staff/departments error:', error);
        return res.status(500).json({ message: 'Something went wrong. Try again.' });
    }
};

const sha256 = (value) => crypto.createHash('sha256').update(value).digest('hex');

const initialsOf = (name) => name.split(/\s+/).filter(Boolean).map((w) => w[0]).join('').replace(/[^A-Za-z]/g, '').slice(0, 3).toUpperCase() || '?';

async function newInvite(userId) {
    const token = crypto.randomBytes(32).toString('base64url');
    await pool.query(
        `UPDATE users SET invite_token_hash = $2, invite_expires_at = NOW() + make_interval(hours => $3) WHERE id = $1`,
        [userId, sha256(token), INVITE_HOURS]
    );
    return `/welcome?token=${token}`;
}

const revokeSessions = (userId) =>
    pool.query('UPDATE refresh_tokens SET revoked_at = NOW() WHERE user_id = $1 AND revoked_at IS NULL', [userId]);

// ---- Departments ---------------------------------------------------------------

const departments = express.Router();
departments.use(requireAuth, requireRole('ADMIN', 'SUPERVISOR'));

const DEPARTMENT_SELECT = `
    SELECT d.id, d.name, d.type, d.description, d.manager_id AS "managerId", m.name AS "managerName",
           (SELECT COUNT(*)::int FROM users u WHERE u.department_id = d.id AND u.active AND u.role <> 'GUARDIAN') AS "staffCount"
    FROM departments d LEFT JOIN users m ON m.id = d.manager_id`;

async function readDepartment(body) {
    const name = text(body?.name, 'Name', { max: 100, required: true });
    const type = body?.type;
    if (!DEPARTMENT_TYPES.includes(type)) throw new BadRequest('Choose the department type.');
    const description = text(body?.description, 'Description', { max: 255 });
    const managerId = optionalId(body?.managerId, 'manager');
    if (managerId) {
        const m = await pool.query("SELECT 1 FROM users WHERE id = $1 AND active AND role <> 'GUARDIAN'", [managerId]);
        if (!m.rows[0]) throw new BadRequest('The manager must be an active staff account.');
    }
    return { name, type, description, managerId };
}

departments.get('/', handle(async (req, res) => {
    const result = await pool.query(`${DEPARTMENT_SELECT} ORDER BY d.name`);
    res.json({ departments: result.rows, types: DEPARTMENT_TYPES });
}));

departments.post('/', handle(async (req, res) => {
    const d = await readDepartment(req.body);
    const { rows } = await pool.query(
        'INSERT INTO departments (name, type, description, manager_id) VALUES ($1, $2, $3, $4) RETURNING id',
        [d.name, d.type, d.description, d.managerId]
    );
    await audit(req, { action: 'DEPARTMENT_CREATED', entityType: 'department', entityId: rows[0].id, details: { name: d.name, type: d.type } });
    const created = await pool.query(`${DEPARTMENT_SELECT} WHERE d.id = $1`, [rows[0].id]);
    res.status(201).json({ department: created.rows[0] });
}));

departments.put('/:id', handle(async (req, res) => {
    const id = paramId(req);
    const d = await readDepartment(req.body);
    const result = await pool.query(
        'UPDATE departments SET name = $2, type = $3, description = $4, manager_id = $5 WHERE id = $1 RETURNING id',
        [id, d.name, d.type, d.description, d.managerId]
    );
    if (!result.rows[0]) throw new BadRequest('Department not found.', 404);
    await audit(req, { action: 'DEPARTMENT_UPDATED', entityType: 'department', entityId: id, details: { name: d.name, type: d.type, managerId: d.managerId } });
    const updated = await pool.query(`${DEPARTMENT_SELECT} WHERE d.id = $1`, [id]);
    res.json({ department: updated.rows[0] });
}));

departments.delete('/:id', handle(async (req, res) => {
    const id = paramId(req);
    const used = await pool.query('SELECT COUNT(*)::int AS n FROM users WHERE department_id = $1', [id]);
    if (used.rows[0].n > 0) throw new BadRequest('Move its staff to another department first.', 409);
    const result = await pool.query('DELETE FROM departments WHERE id = $1 RETURNING name', [id]);
    if (!result.rows[0]) throw new BadRequest('Department not found.', 404);
    await audit(req, { action: 'DEPARTMENT_DELETED', entityType: 'department', entityId: id, details: { name: result.rows[0].name } });
    res.status(204).end();
}));

// ---- Staff accounts --------------------------------------------------------------

const staff = express.Router();
staff.use(requireAuth, requireRole('ADMIN', 'SUPERVISOR'));

const STAFF_SELECT = `
    SELECT u.id, u.name, u.initials, u.email, u.role, u.department_id AS "departmentId", d.name AS "departmentName",
           u.mfa_required AS "mfaRequired", u.mfa_enabled AS "mfaEnabled", u.active,
           to_char(u.last_login_at, 'YYYY-MM-DD"T"HH24:MI:SS') AS "lastLoginAt",
           (u.invite_token_hash IS NOT NULL AND u.last_login_at IS NULL) AS "invitePending",
           (u.locked_until IS NOT NULL AND u.locked_until > NOW()) AS locked
    FROM users u LEFT JOIN departments d ON d.id = u.department_id`;

async function readStaff(req) {
    const body = req.body || {};
    const name = text(body.name, 'Full name', { max: 150, required: true });
    const email = text(body.email, 'Email', { max: 255, required: true }).toLowerCase();
    if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) throw new BadRequest('Enter a valid email.');
    const role = body.role;
    if (!STAFF_ROLES.includes(role)) throw new BadRequest('Choose a staff role.');
    if (role === 'ADMIN' && req.user.role !== 'ADMIN') throw new BadRequest('Only a system administrator can give the administrator role.', 403);
    const departmentId = optionalId(body.departmentId, 'department');
    if (departmentId) {
        const d = await pool.query('SELECT 1 FROM departments WHERE id = $1', [departmentId]);
        if (!d.rows[0]) throw new BadRequest('Department not found.');
    }
    const mfaRequired = MFA_ROLES.includes(role) ? true : body.mfaRequired === true;
    return { name, email, role, departmentId, mfaRequired };
}

// Loads a staff account the current user may manage.
async function manageable(req, id) {
    const target = (await pool.query("SELECT * FROM users WHERE id = $1 AND role <> 'GUARDIAN'", [id])).rows[0];
    if (!target) throw new BadRequest('Staff account not found.', 404);
    if (target.role === 'ADMIN' && req.user.role !== 'ADMIN') {
        throw new BadRequest('Only a system administrator can change an administrator account.', 403);
    }
    return target;
}

staff.get('/', handle(async (req, res) => {
    const result = await pool.query(`${STAFF_SELECT} WHERE u.role <> 'GUARDIAN' ORDER BY u.active DESC, u.name`);
    res.json({ staff: result.rows });
}));

staff.post('/', handle(async (req, res) => {
    const s = await readStaff(req);
    // A random password nobody knows: the account opens only through the invitation link.
    const unusable = await bcrypt.hash(crypto.randomBytes(32).toString('hex'), 10);
    const { rows } = await pool.query(
        `INSERT INTO users (name, initials, email, password_hash, role, department_id, mfa_required)
         VALUES ($1, $2, $3, $4, $5, $6, $7) RETURNING id`,
        [s.name, initialsOf(s.name), s.email, unusable, s.role, s.departmentId, s.mfaRequired]
    );
    const id = rows[0].id;
    const inviteUrl = await newInvite(id);
    await audit(req, { action: 'STAFF_CREATED', entityType: 'user', entityId: id, details: { role: s.role, departmentId: s.departmentId, mfaRequired: s.mfaRequired } });
    const created = await pool.query(`${STAFF_SELECT} WHERE u.id = $1`, [id]);
    res.status(201).json({ staff: created.rows[0], inviteUrl, inviteHours: INVITE_HOURS });
}));

staff.put('/:id', handle(async (req, res) => {
    const id = paramId(req);
    const target = await manageable(req, id);
    const s = await readStaff(req);
    if (id === req.user.id && s.role !== target.role) throw new BadRequest('You cannot change your own role.', 403);

    await pool.query(
        `UPDATE users SET name = $2, initials = $3, email = $4, role = $5, department_id = $6, mfa_required = $7 WHERE id = $1`,
        [id, s.name, initialsOf(s.name), s.email, s.role, s.departmentId, s.mfaRequired]
    );
    const changed = {};
    if (target.role !== s.role) changed.role = `${target.role} -> ${s.role}`;
    if (target.email !== s.email) changed.email = `${target.email} -> ${s.email}`;
    if (target.department_id !== s.departmentId) changed.departmentId = `${target.department_id ?? '-'} -> ${s.departmentId ?? '-'}`;
    if (target.mfa_required !== s.mfaRequired) changed.mfaRequired = s.mfaRequired;
    if (target.name !== s.name) changed.name = s.name;
    // A new role or email takes effect at the next sign-in.
    if (changed.role || changed.email) await revokeSessions(id);
    await audit(req, { action: 'STAFF_UPDATED', entityType: 'user', entityId: id, details: changed });
    const updated = await pool.query(`${STAFF_SELECT} WHERE u.id = $1`, [id]);
    res.json({ staff: updated.rows[0] });
}));

staff.patch('/:id/active', handle(async (req, res) => {
    const id = paramId(req);
    if (typeof req.body?.active !== 'boolean') throw new BadRequest('active must be true or false.');
    if (id === req.user.id) throw new BadRequest('You cannot disable your own account.', 403);
    await manageable(req, id);
    const active = req.body.active;
    await pool.query('UPDATE users SET active = $2, failed_attempts = 0, locked_until = NULL WHERE id = $1', [id, active]);
    if (!active) {
        await revokeSessions(id);
        await pool.query('UPDATE departments SET manager_id = NULL WHERE manager_id = $1', [id]);
    }
    await audit(req, { action: active ? 'STAFF_ENABLED' : 'STAFF_DISABLED', entityType: 'user', entityId: id });
    const updated = await pool.query(`${STAFF_SELECT} WHERE u.id = $1`, [id]);
    res.json({ staff: updated.rows[0] });
}));

staff.post('/:id/invite', handle(async (req, res) => {
    const id = paramId(req);
    const target = await manageable(req, id);
    if (!target.active) throw new BadRequest('Enable the account first.', 409);
    const inviteUrl = await newInvite(id);
    await audit(req, { action: 'STAFF_INVITE_SENT', entityType: 'user', entityId: id });
    res.json({ inviteUrl, inviteHours: INVITE_HOURS });
}));

staff.post('/:id/reset-mfa', handle(async (req, res) => {
    const id = paramId(req);
    if (id === req.user.id) throw new BadRequest('Ask another administrator to reset your own two-step verification.', 403);
    await manageable(req, id);
    await pool.query('UPDATE users SET mfa_enabled = FALSE, mfa_secret = NULL WHERE id = $1', [id]);
    await revokeSessions(id);
    await audit(req, { action: 'STAFF_MFA_RESET', entityType: 'user', entityId: id });
    const updated = await pool.query(`${STAFF_SELECT} WHERE u.id = $1`, [id]);
    res.json({ staff: updated.rows[0] });
}));

module.exports = { departments, staff, sha256 };
