// Creates one demo staff account per role (fake people, as the cahier des charges requires).
// Usage: npm run db:seed:users   (password: SEED_PASSWORD, default Demo2026!)
// Existing accounts are left untouched.
const bcrypt = require('bcryptjs');
const pool = require('../db');

const PASSWORD = process.env.SEED_PASSWORD || 'Demo2026!';

// Same accounts as the old front-end demo in src/auth/AuthContext.jsx.
const USERS = [
  { email: 'admin@renova.demo', name: 'Admin R.', initials: 'AR', role: 'ADMIN', mfa: true },
  { email: 'supervisor@renova.demo', name: 'Salma M.', initials: 'SM', role: 'SUPERVISOR', mfa: true },
  { email: 'medical@renova.demo', name: 'Dr. L. Ferchichi', initials: 'LF', role: 'MEDICAL', mfa: true },
  { email: 'educator@renova.demo', name: 'K. Haddad', initials: 'KH', role: 'EDUCATOR', mfa: false },
  { email: 'trainer@renova.demo', name: 'Nour S.', initials: 'NS', role: 'TRAINER', mfa: false },
  { email: 'social@renova.demo', name: 'I. Gharbi', initials: 'IG', role: 'SOCIAL_WORKER', mfa: false },
  { email: 'supervision@renova.demo', name: 'F. Zitouni', initials: 'FZ', role: 'SUPERVISION', mfa: false }
];

async function seed() {
  const hash = await bcrypt.hash(PASSWORD, 12);
  for (const u of USERS) {
    const result = await pool.query(
      `INSERT INTO users (email, name, initials, role, password_hash, mfa_required)
       VALUES ($1, $2, $3, $4, $5, $6)
       ON CONFLICT (email) DO NOTHING
       RETURNING id`,
      [u.email, u.name, u.initials, u.role, hash, u.mfa]
    );
    console.log(`${result.rowCount ? 'created ' : 'exists  '} ${u.email} (${u.role})`);
  }
  // Each demo account in the department of its role (departments come from migration 008).
  await pool.query(`
    UPDATE users u SET department_id = d.id
    FROM departments d
    WHERE u.department_id IS NULL AND d.name = CASE u.role
      WHEN 'ADMIN' THEN 'Administration' WHEN 'EDUCATOR' THEN 'Education' WHEN 'TRAINER' THEN 'Workshops'
      WHEN 'MEDICAL' THEN 'Infirmary' WHEN 'SOCIAL_WORKER' THEN 'Social services'
      WHEN 'SUPERVISOR' THEN 'Supervision' WHEN 'SUPERVISION' THEN 'Supervision' END`);
  await pool.query(`
    UPDATE departments d SET manager_id = (
      SELECT u.id FROM users u WHERE u.department_id = d.id AND u.active
      ORDER BY (u.role = 'SUPERVISOR') DESC, u.id LIMIT 1)
    WHERE d.manager_id IS NULL`);
  await pool.end();
}

seed().catch((error) => {
  console.error('Seeding users failed:', error.message);
  process.exit(1);
});
