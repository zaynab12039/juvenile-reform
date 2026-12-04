// Staff sign-in: password, then a 6-digit code from an authenticator app,
// then a 15-minute JWT access token plus a refresh token in an httpOnly cookie.
//
//   POST /api/auth/login    { email, password }  -> { mfa: 'verify' | 'setup', mfaToken, qr? }
//                                                  or { accessToken, user } when 2FA is off
//   POST /api/auth/mfa      { mfaToken, code }   -> { accessToken, user }
//   POST /api/auth/refresh  (cookie)             -> { accessToken, user }
//   POST /api/auth/logout   (cookie)             -> 204
//   GET  /api/auth/me       (Bearer token)       -> { user }
//   POST /api/auth/invite/check  { token }            -> { name, email } of the invited staff account
//   POST /api/auth/invite        { token, password }  sets the password chosen from the invitation link

const crypto = require('crypto');
const express = require('express');
const bcrypt = require('bcryptjs');
const { authenticator } = require('otplib');
const QRCode = require('qrcode');
const pool = require('../db');
const audit = require('../audit');
const { signAccessToken, signMfaToken, verify, requireAuth } = require('../middleware/auth');

const router = express.Router();

const MAX_ATTEMPTS = 5;
const LOCK_MINUTES = 15;
const REFRESH_DAYS = 7;
const COOKIE = 'refresh_token';
const ISSUER = 'Renova';
// Compared against when the email is unknown, so timing does not reveal accounts.
const DUMMY_HASH = bcrypt.hashSync('not-a-real-password', 10);

authenticator.options = { window: 1 }; // accept the previous/next 30 s code too

const publicUser = (u) => ({ id: u.id, email: u.email, name: u.name, initials: u.initials, role: u.role });
const hash = (token) => crypto.createHash('sha256').update(token).digest('hex');

const cookieOptions = {
    httpOnly: true,
    sameSite: 'strict',
    // HTTPS-only in production; COOKIE_SECURE=false allows the Docker demo on http://localhost.
    secure: process.env.COOKIE_SECURE ? process.env.COOKIE_SECURE === 'true' : process.env.NODE_ENV === 'production',
    path: '/api/auth',
    maxAge: REFRESH_DAYS * 24 * 60 * 60 * 1000
};

async function findUserById(id) {
    const result = await pool.query('SELECT * FROM users WHERE id = $1', [id]);
    return result.rows[0] || null;
}

async function recordFailure(user) {
    await pool.query(
        `UPDATE users
         SET failed_attempts = failed_attempts + 1,
             locked_until = CASE WHEN failed_attempts + 1 >= $2
                                 THEN NOW() + ($3 || ' minutes')::INTERVAL
                                 ELSE locked_until END
         WHERE id = $1`,
        [user.id, MAX_ATTEMPTS, String(LOCK_MINUTES)]
    );
}

const isLocked = (user) => user.locked_until && new Date(user.locked_until) > new Date();

// Creates the refresh token, sets the cookie and returns the response body.
async function startSession(req, res, user) {
    const refreshToken = crypto.randomBytes(48).toString('base64url');
    await pool.query(
        `INSERT INTO refresh_tokens (user_id, token_hash, expires_at)
         VALUES ($1, $2, NOW() + ($3 || ' days')::INTERVAL)`,
        [user.id, hash(refreshToken), String(REFRESH_DAYS)]
    );
    await pool.query(
        'UPDATE users SET failed_attempts = 0, locked_until = NULL, last_login_at = NOW() WHERE id = $1',
        [user.id]
    );
    await audit(req, { userId: user.id, role: user.role, action: 'LOGIN', entityType: 'user', entityId: user.id });

    res.cookie(COOKIE, refreshToken, cookieOptions);
    return { accessToken: signAccessToken(user), user: publicUser(user) };
}

router.post('/login', async (req, res) => {
    const email = typeof req.body?.email === 'string' ? req.body.email.trim().toLowerCase() : '';
    const password = typeof req.body?.password === 'string' ? req.body.password : '';
    if (!email || !password) {
        return res.status(400).json({ message: 'Enter your email and password.' });
    }

    try {
        const result = await pool.query('SELECT * FROM users WHERE email = $1', [email]);
        const user = result.rows[0];

        if (user && isLocked(user)) {
            return res.status(423).json({
                message: 'This account is temporarily locked after too many failed attempts.'
            });
        }

        const passwordOk = await bcrypt.compare(password, user ? user.password_hash : DUMMY_HASH);
        if (!user || !user.active || !passwordOk) {
            if (user) {
                await recordFailure(user);
                await audit(req, { userId: user.id, role: user.role, action: 'LOGIN_FAILED', entityType: 'user', entityId: user.id });
            }
            // Same message whether the email exists or not.
            return res.status(401).json({ message: 'Incorrect email or password.' });
        }

        // Family accounts open only after the center has checked the documents (FR-18).
        if (user.role === 'GUARDIAN') {
            const links = await pool.query('SELECT status FROM guardian_links WHERE user_id = $1', [user.id]);
            const statuses = links.rows.map((l) => l.status);
            if (!statuses.includes('VERIFIED')) {
                return res.status(403).json({
                    message: statuses.includes('PENDING')
                        ? 'Your family access is waiting for the center to check your documents.'
                        : 'Your family access request was not accepted. Contact the center.'
                });
            }
        }

        if (!user.mfa_required) {
            return res.json(await startSession(req, res, user));
        }

        if (user.mfa_enabled && user.mfa_secret) {
            return res.json({ mfa: 'verify', mfaToken: signMfaToken(user.id, false) });
        }

        // First sign-in: create a secret and show it as a QR code to scan once.
        // Until the first code is verified, every sign-in shows the SAME secret,
        // so a QR code scanned earlier keeps working.
        let secret = user.mfa_secret;
        if (!secret) {
            secret = authenticator.generateSecret();
            await pool.query('UPDATE users SET mfa_secret = $1 WHERE id = $2', [secret, user.id]);
        }
        const otpauth = authenticator.keyuri(user.email, ISSUER, secret);
        return res.json({
            mfa: 'setup',
            mfaToken: signMfaToken(user.id, true),
            qr: await QRCode.toDataURL(otpauth),
            secret
        });
    } catch (error) {
        console.error('Login error:', error);
        return res.status(500).json({ message: 'Sign-in failed. Try again.' });
    }
});

router.post('/mfa', async (req, res) => {
    const code = typeof req.body?.code === 'string' ? req.body.code.trim() : '';
    let payload;
    try {
        payload = verify(req.body?.mfaToken, 'mfa');
    } catch {
        return res.status(401).json({ message: 'Session expired. Sign in again.' });
    }

    try {
        const user = await findUserById(Number(payload.sub));
        if (!user || !user.active || !user.mfa_secret) {
            return res.status(401).json({ message: 'Session expired. Sign in again.' });
        }
        if (isLocked(user)) {
            return res.status(423).json({
                message: 'This account is temporarily locked after too many failed attempts.'
            });
        }
        if (!/^\d{6}$/.test(code) || !authenticator.check(code, user.mfa_secret)) {
            await recordFailure(user);
            await audit(req, { userId: user.id, role: user.role, action: 'MFA_FAILED', entityType: 'user', entityId: user.id });
            return res.status(401).json({ message: 'Invalid code. Check your authenticator app.' });
        }

        if (payload.setup && !user.mfa_enabled) {
            await pool.query('UPDATE users SET mfa_enabled = TRUE WHERE id = $1', [user.id]);
            await audit(req, { userId: user.id, role: user.role, action: 'MFA_ENABLED', entityType: 'user', entityId: user.id });
        }
        return res.json(await startSession(req, res, user));
    } catch (error) {
        console.error('MFA error:', error);
        return res.status(500).json({ message: 'Verification failed. Try again.' });
    }
});

router.post('/refresh', async (req, res) => {
    const token = req.cookies?.[COOKIE];
    if (!token) return res.status(401).json({ message: 'Not signed in.' });

    const client = await pool.connect();
    try {
        await client.query('BEGIN');
        // Rotate: the old token is revoked and a new one issued in the same step.
        const result = await client.query(
            `UPDATE refresh_tokens SET revoked_at = NOW()
             WHERE token_hash = $1 AND revoked_at IS NULL AND expires_at > NOW()
             RETURNING user_id`,
            [hash(token)]
        );
        const row = result.rows[0];
        const user = row ? (await client.query('SELECT * FROM users WHERE id = $1', [row.user_id])).rows[0] : null;
        if (!user || !user.active) {
            await client.query('ROLLBACK');
            res.clearCookie(COOKIE, { ...cookieOptions, maxAge: undefined });
            return res.status(401).json({ message: 'Session expired. Sign in again.' });
        }

        const next = crypto.randomBytes(48).toString('base64url');
        await client.query(
            `INSERT INTO refresh_tokens (user_id, token_hash, expires_at)
             VALUES ($1, $2, NOW() + ($3 || ' days')::INTERVAL)`,
            [user.id, hash(next), String(REFRESH_DAYS)]
        );
        await client.query('COMMIT');

        res.cookie(COOKIE, next, cookieOptions);
        return res.json({ accessToken: signAccessToken(user), user: publicUser(user) });
    } catch (error) {
        await client.query('ROLLBACK');
        console.error('Refresh error:', error);
        return res.status(500).json({ message: 'Could not restore the session.' });
    } finally {
        client.release();
    }
});

router.post('/logout', async (req, res) => {
    const token = req.cookies?.[COOKIE];
    try {
        if (token) {
            const result = await pool.query(
                `UPDATE refresh_tokens SET revoked_at = NOW()
                 WHERE token_hash = $1 AND revoked_at IS NULL
                 RETURNING user_id`,
                [hash(token)]
            );
            if (result.rows[0]) {
                await audit(req, { userId: result.rows[0].user_id, action: 'LOGOUT', entityType: 'user', entityId: result.rows[0].user_id });
            }
        }
    } catch (error) {
        console.error('Logout error:', error);
    }
    res.clearCookie(COOKIE, { ...cookieOptions, maxAge: undefined });
    return res.status(204).end();
});

// ---- Invitation link sent when a staff account is created (routes/staff.js) ----

async function findInvite(token) {
    if (typeof token !== 'string' || token.length < 20 || token.length > 100) return null;
    const result = await pool.query(
        'SELECT * FROM users WHERE invite_token_hash = $1 AND invite_expires_at > NOW() AND active',
        [hash(token)]
    );
    return result.rows[0] || null;
}

router.post('/invite/check', async (req, res) => {
    try {
        const user = await findInvite(req.body?.token);
        if (!user) return res.status(404).json({ message: 'This link is not valid any more. Ask the center for a new one.' });
        return res.json({ name: user.name, email: user.email });
    } catch (error) {
        console.error('Invite check error:', error);
        return res.status(500).json({ message: 'Could not check the link.' });
    }
});

router.post('/invite', async (req, res) => {
    const password = typeof req.body?.password === 'string' ? req.body.password : '';
    if (password.length < 10) return res.status(400).json({ message: 'The password needs at least 10 characters.' });
    if (password.length > 128) return res.status(400).json({ message: 'The password is too long.' });
    try {
        const user = await findInvite(req.body?.token);
        if (!user) return res.status(404).json({ message: 'This link is not valid any more. Ask the center for a new one.' });
        const passwordHash = await bcrypt.hash(password, 12);
        // One use only: the link stops working once the password is set.
        await pool.query(
            `UPDATE users SET password_hash = $2, invite_token_hash = NULL, invite_expires_at = NULL,
                              failed_attempts = 0, locked_until = NULL
             WHERE id = $1`,
            [user.id, passwordHash]
        );
        await pool.query('UPDATE refresh_tokens SET revoked_at = NOW() WHERE user_id = $1 AND revoked_at IS NULL', [user.id]);
        await audit(req, { userId: user.id, role: user.role, action: 'INVITE_ACCEPTED', entityType: 'user', entityId: user.id });
        return res.json({ email: user.email });
    } catch (error) {
        console.error('Invite error:', error);
        return res.status(500).json({ message: 'Could not set the password.' });
    }
});

router.get('/me', requireAuth, async (req, res) => {
    const user = await findUserById(req.user.id);
    if (!user || !user.active) return res.status(401).json({ message: 'Not signed in.' });
    return res.json({ user: publicUser(user) });
});

module.exports = router;
