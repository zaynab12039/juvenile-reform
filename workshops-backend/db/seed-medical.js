// Fake medical data for the demo (the same examples the Medical page used as mock data).
// Usage: npm run db:seed:medical   (after db:migrate and db:seed:users)
// Does nothing if consultations already exist. Values are encrypted like real ones.
const pool = require('../db');
const { encrypt, encryptJson } = require('../crypto');

async function seed() {
  const client = await pool.connect();
  try {
    const existing = await client.query('SELECT COUNT(*)::INTEGER AS n FROM medical_consultations');
    if (existing.rows[0].n > 0) {
      console.log('Medical data already exists: nothing added.');
      return;
    }
    const doctor = (await client.query(`SELECT id FROM users WHERE role = 'MEDICAL' ORDER BY id LIMIT 1`)).rows[0];
    const residents = (await client.query(`SELECT id FROM residents ORDER BY id`)).rows.map((r) => r.id);
    if (!doctor || residents.length === 0) throw new Error('Needs residents and a MEDICAL user (npm run db:seed:users).');

    const [first, second, third] = residents;
    await client.query('BEGIN');

    const records = [
      [first, 'A+', ['Penicillin', 'Peanuts'], 'No peanuts'],
      [second, 'O+', [], null],
      [third, 'B-', ['Gluten'], 'Gluten-free meals']
    ].filter(([id]) => id);
    for (const [id, blood, allergies, diet] of records) {
      await client.query(
        `INSERT INTO medical_records (resident_id, blood_group, allergies_enc, dietary_flag, updated_by)
         VALUES ($1, $2, $3, $4, $5) ON CONFLICT (resident_id) DO NOTHING`,
        [id, blood, encryptJson(allergies), diet, doctor.id]
      );
    }

    const consultations = [
      [first, `CURRENT_DATE - 300`, 'Admission check-up', 'General health good. Vaccination record verified.'],
      [first, `CURRENT_DATE - 37`, 'Injury', 'Sprained right wrist during football. Bandage applied, rest for 10 days.'],
      [first, `CURRENT_DATE - 23`, 'Follow-up', 'Wrist healing well after the sports injury. Light workshop activity allowed.'],
      [second, `CURRENT_DATE - 12`, 'Dental', 'Routine check. One cavity to treat at the next visit.']
    ].filter(([id]) => id);
    for (const [id, dateSql, type, notes] of consultations) {
      await client.query(
        `INSERT INTO medical_consultations (resident_id, consulted_on, type, notes_enc, author_id)
         VALUES ($1, ${dateSql}, $2, $3, $4)`,
        [id, type, encrypt(notes), doctor.id]
      );
    }

    await client.query(
      `INSERT INTO medical_treatments (resident_id, name_enc, dose_enc, schedule_enc, until, created_by) VALUES
         ($1, $2, $3, $4, CURRENT_DATE + 5, $8),
         ($1, $5, $6, $7, CURRENT_DATE + 15, $8)`,
      [first, encrypt('Paracetamol'), encrypt('500 mg'), encrypt('If pain, max 3 per day'),
       encrypt('Wrist support'), null, encrypt('During workshop sessions'), doctor.id]
    );

    await client.query('COMMIT');
    console.log('Demo medical data added.');
  } catch (error) {
    await client.query('ROLLBACK').catch(() => {});
    throw error;
  } finally {
    client.release();
    await pool.end();
  }
}

seed().catch((error) => {
  console.error('Seeding medical data failed:', error.message);
  process.exit(1);
});
