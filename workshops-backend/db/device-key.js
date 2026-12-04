// Creates a new key for one IoT device and prints it once.
// Usage: npm run device:key -- PANIC-01
// Only the sha256 hash is stored; a new key replaces the old one.
// Flash the printed key on the ESP32 and send it in the X-Device-Key header.
const crypto = require('crypto');
const pool = require('../db');

async function main() {
  const code = process.argv[2];
  if (!code) {
    const list = await pool.query('SELECT reader_code, device_name, device_type FROM iot_devices ORDER BY id');
    console.log('Usage: npm run device:key -- <reader_code>\n');
    for (const d of list.rows) console.log(`  ${d.reader_code.padEnd(10)} ${d.device_type.padEnd(13)} ${d.device_name}`);
    return;
  }
  const key = crypto.randomBytes(24).toString('base64url');
  const hash = crypto.createHash('sha256').update(key).digest('hex');
  const result = await pool.query(
    'UPDATE iot_devices SET api_key_hash = $2 WHERE reader_code = $1 RETURNING device_name',
    [code, hash]
  );
  if (!result.rows[0]) {
    console.error(`No device with code ${code}.`);
    process.exitCode = 1;
    return;
  }
  console.log(`Key for ${code} (${result.rows[0].device_name}), shown only once:\n\n  ${key}\n`);
}

main()
  .catch((error) => {
    console.error(error.message);
    process.exitCode = 1;
  })
  .finally(() => pool.end());
