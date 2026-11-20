// Column-level encryption for medical data (cahier des charges 2.3).
// AES-256-GCM; stored as "v1:<iv>:<tag>:<ciphertext>" in base64.
// Key: MEDICAL_ENCRYPTION_KEY = 64 hex characters (32 bytes). Keep it out of Git:
// losing it makes the medical data unreadable.
const crypto = require('crypto');

function loadKey() {
    const hex = process.env.MEDICAL_ENCRYPTION_KEY;
    if (hex) {
        if (!/^[0-9a-fA-F]{64}$/.test(hex)) {
            throw new Error('MEDICAL_ENCRYPTION_KEY must be 64 hex characters (32 bytes).');
        }
        return Buffer.from(hex, 'hex');
    }
    if (process.env.NODE_ENV === 'production') {
        throw new Error('MEDICAL_ENCRYPTION_KEY must be set in production.');
    }
    // Fixed development key so local data stays readable across restarts. Never use in production.
    console.warn('MEDICAL_ENCRYPTION_KEY is not set: using the development key (fake data only).');
    return crypto.createHash('sha256').update('renova-development-only-medical-key').digest();
}

const KEY = loadKey();

function encrypt(value) {
    if (value === null || value === undefined || value === '') return null;
    const iv = crypto.randomBytes(12);
    const cipher = crypto.createCipheriv('aes-256-gcm', KEY, iv);
    const data = Buffer.concat([cipher.update(String(value), 'utf8'), cipher.final()]);
    return ['v1', iv.toString('base64'), cipher.getAuthTag().toString('base64'), data.toString('base64')].join(':');
}

function decrypt(stored) {
    if (!stored) return null;
    const [version, iv, tag, data] = stored.split(':');
    if (version !== 'v1') throw new Error('Unknown encryption format');
    const decipher = crypto.createDecipheriv('aes-256-gcm', KEY, Buffer.from(iv, 'base64'));
    decipher.setAuthTag(Buffer.from(tag, 'base64'));
    return Buffer.concat([decipher.update(Buffer.from(data, 'base64')), decipher.final()]).toString('utf8');
}

const encryptJson = (value) => encrypt(JSON.stringify(value));
const decryptJson = (stored) => (stored ? JSON.parse(decrypt(stored)) : null);

module.exports = { encrypt, decrypt, encryptJson, decryptJson };
