// Demo residents, workshops, RFID readers and cards for an empty database (Docker, CI, new laptop).
// Synthetic data only. Usage: npm run db:seed:base   (after db:migrate and db:seed:users)
// Does nothing if residents already exist. `npm run db:setup` runs every step in order.
const pool = require('../db');

const RESIDENTS = [
  [9, 'Amine K.', 'R-2026-009', 'AK', 'Workshops', '2026-02-02', '2009-01-19', 'K. Haddad', 'I. Gharbi'],
  [14, 'Youssef B.', 'R-2026-014', 'YB', 'Education', '2026-03-12', '2010-05-04', 'K. Haddad', 'I. Gharbi'],
  [22, 'Rayen T.', 'R-2026-022', 'RT', 'Education', '2026-04-27', '2010-09-08', 'S. Trabelsi', 'M. Jlassi'],
  [31, 'Skander M.', 'R-2026-031', 'SM', 'Workshops', '2026-06-15', '2009-11-30', 'S. Trabelsi', 'M. Jlassi'],
  [40, 'Hamza J.', 'R-2026-040', 'HJ', 'Education', '2026-07-03', '2010-02-11', 'K. Haddad', 'I. Gharbi'],
  [47, 'Wassim O.', 'R-2026-047', 'WO', 'Workshops', '2026-08-21', '2009-06-25', 'S. Trabelsi', 'M. Jlassi'],
];

const READERS = [
  ['WS-02', 'Carpentry RFID Reader'],
  ['WS-03', 'Electrical Basics RFID Reader'],
  ['WS-04', 'Cooking RFID Reader'],
  ['WS-05', 'IT Basics RFID Reader'],
];

const WORKSHOPS = [
  ['Carpentry', 'Mon, Wed, Fri · 09:00 – 11:00', 'Nour S.', 'B1', 'WS-02', [9, 40], ['Measuring and marking', 'Safe use of hand tools', 'Simple joints']],
  ['Electrical basics', 'Tue, Thu · 09:00 – 11:30', 'Nour S.', 'B2', 'WS-03', [14, 47], ['Safety rules', 'Simple circuit']],
  ['Cooking', 'Mon, Thu · 14:00 – 16:00', 'A. Mabrouk', 'C1', 'WS-04', [22], ['Kitchen hygiene', 'Knife skills']],
  ['IT basics', 'Wed, Fri · 14:00 – 15:30', 'A. Mabrouk', 'A3', 'WS-05', [31], ['Typing', 'Using a spreadsheet']],
];

const CARDS = [['32D0FA06', 9], ['073F2307', 14]];

async function seed() {
  const client = await pool.connect();
  try {
    const existing = await client.query('SELECT COUNT(*)::int AS n FROM residents');
    if (existing.rows[0].n > 0) {
      console.log('Residents already exist: base demo data not added.');
      return;
    }
    await client.query('BEGIN');
    for (const r of RESIDENTS) {
      await client.query(
        `INSERT INTO residents (id, name, file_number, initials, department, admitted_at, birth_date, educator, social_worker, status)
         VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, 'Active')`, r);
    }
    await client.query("SELECT setval('residents_id_seq', (SELECT MAX(id) FROM residents))");

    for (const [code, name] of READERS) {
      await client.query(
        `INSERT INTO iot_devices (reader_code, device_name, device_type) VALUES ($1, $2, 'RFID_READER')
         ON CONFLICT (reader_code) DO NOTHING`, [code, name]);
    }
    for (const [name, schedule, trainer, room, reader, residents, skills] of WORKSHOPS) {
      const id = (await client.query(
        'INSERT INTO workshops (name, schedule, trainer, room, reader_code) VALUES ($1, $2, $3, $4, $5) RETURNING id',
        [name, schedule, trainer, room, reader])).rows[0].id;
      for (const rid of residents) {
        await client.query('INSERT INTO workshop_enrollments (workshop_id, resident_id) VALUES ($1, $2)', [id, rid]);
      }
      for (const skill of skills) {
        await client.query('INSERT INTO skills (workshop_id, name) VALUES ($1, $2)', [id, skill]);
      }
    }
    for (const [uid, rid] of CARDS) {
      await client.query('INSERT INTO rfid_cards (uid, resident_id) VALUES ($1, $2)', [uid, rid]);
    }

    // Links that the migrations make when residents and users already exist.
    await client.query(`
      INSERT INTO class_enrollments (class_id, resident_id)
      SELECT c.id, r.id FROM classes c JOIN residents r ON (c.name = 'Civic education' OR r.department = 'Education')
      ON CONFLICT DO NOTHING`);
    await client.query(`
      UPDATE workshops w SET trainer_id = u.id FROM users u
      WHERE w.trainer_id IS NULL AND u.role = 'TRAINER' AND u.name = w.trainer`);
    await client.query(`
      UPDATE classes SET teacher_id = (SELECT id FROM users WHERE email = 'educator@renova.demo')
      WHERE teacher_id IS NULL`);
    await client.query(`
      INSERT INTO social_cases (resident_id, social_worker_id)
      SELECT r.id, (SELECT u.id FROM users u WHERE u.role = 'SOCIAL_WORKER' AND u.active AND u.name = r.social_worker LIMIT 1)
      FROM residents r
      ON CONFLICT (resident_id) DO NOTHING`);
    await client.query('COMMIT');
    console.log(`Added ${RESIDENTS.length} residents, ${WORKSHOPS.length} workshops, ${READERS.length} RFID readers and ${CARDS.length} cards.`);
  } catch (error) {
    await client.query('ROLLBACK').catch(() => {});
    throw error;
  } finally {
    client.release();
    await pool.end();
  }
}

seed().catch((error) => {
  console.error('Seeding base data failed:', error.message);
  process.exit(1);
});
