// IoT devices (ESP32 RFID readers, panic buttons, sensors) authenticate with the X-Device-Key header.
// Only the sha256 of each key is stored (iot_devices.api_key_hash); create one with
// `npm run device:key -- <reader_code>`.
const crypto = require('crypto');
const pool = require('../db');

const hashKey = (key) => crypto.createHash('sha256').update(key).digest('hex');

// Sets req.device to the matching iot_devices row, of one of the given types.
function requireDevice(...types) {
    return async (req, res, next) => {
        const key = req.get('X-Device-Key') || '';
        if (!key) return res.status(401).json({ message: 'Device key required.' });
        try {
            const found = await pool.query('SELECT * FROM iot_devices WHERE api_key_hash = $1', [hashKey(key)]);
            const device = found.rows[0];
            if (!device) {
                console.warn(`Rejected device key from ${req.ip} on ${req.method} ${req.originalUrl}`);
                return res.status(401).json({ message: 'Unknown device key.' });
            }
            if (types.length && !types.includes(device.device_type)) {
                return res.status(403).json({ message: 'This device is not allowed here.' });
            }
            await pool.query('UPDATE iot_devices SET last_seen_at = NOW() WHERE id = $1', [device.id]);
            req.device = device;
            return next();
        } catch (error) {
            console.error('Device auth error:', error.message);
            return res.status(500).json({ message: 'Could not check the device.' });
        }
    };
}

module.exports = { hashKey, requireDevice };
