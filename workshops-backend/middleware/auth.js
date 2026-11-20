// JWT checks for protected routes.
// requireAuth sets req.user = { id, role, name }, the shape routes/points.js expects.
const crypto = require('crypto');
const jwt = require('jsonwebtoken');

let secret = process.env.JWT_SECRET;
if (!secret) {
    if (process.env.NODE_ENV === 'production') {
        throw new Error('JWT_SECRET must be set in production.');
    }
    // Development fallback: sessions survive restarts through the refresh cookie.
    secret = crypto.randomBytes(48).toString('hex');
    console.warn('JWT_SECRET is not set: using a random development secret.');
}

const ACCESS_TTL = '15m';
const MFA_TTL = '5m';

function signAccessToken(user) {
    return jwt.sign(
        { role: user.role, name: user.name, typ: 'access' },
        secret,
        { subject: String(user.id), expiresIn: ACCESS_TTL }
    );
}

// Short-lived token proving the password step passed, used only by /auth/mfa.
function signMfaToken(userId, setup) {
    return jwt.sign({ typ: 'mfa', setup }, secret, { subject: String(userId), expiresIn: MFA_TTL });
}

function verify(token, typ) {
    const payload = jwt.verify(token, secret, { algorithms: ['HS256'] });
    if (payload.typ !== typ) throw new Error('Wrong token type');
    return payload;
}

function requireAuth(req, res, next) {
    const header = req.get('Authorization') || '';
    const [scheme, token] = header.split(' ');
    if (scheme !== 'Bearer' || !token) {
        return res.status(401).json({ message: 'Authentication is required.' });
    }
    try {
        const payload = verify(token, 'access');
        req.user = { id: Number(payload.sub), role: payload.role, name: payload.name };
        return next();
    } catch {
        return res.status(401).json({ message: 'Session expired. Sign in again.' });
    }
}

function requireRole(...roles) {
    return (req, res, next) => {
        if (!req.user) return res.status(401).json({ message: 'Authentication is required.' });
        if (!roles.includes(req.user.role)) {
            return res.status(403).json({ message: 'You are not allowed to do this.' });
        }
        return next();
    };
}

module.exports = { signAccessToken, signMfaToken, verify, requireAuth, requireRole };
