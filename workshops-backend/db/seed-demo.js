// Fills the dashboard with fake demo activity for the current week:
// point rules and transactions, incidents, workshop sessions and attendance.
// Usage: npm run db:seed:demo   (run db:seed:users first)
// Does nothing if point transactions already exist.
const pool = require('../db');

async function seed() {
  const client = await pool.connect();
  try {
    const existing = await client.query('SELECT COUNT(*)::INTEGER AS n FROM point_transactions');
    if (existing.rows[0].n > 0) {
      console.log('Point transactions already exist: demo data not added.');
      return;
    }

    const residents = (await client.query(
      `SELECT id FROM residents WHERE status = 'Active' ORDER BY id`
    )).rows.map((r) => r.id);
    const workshops = (await client.query('SELECT id FROM workshops ORDER BY id')).rows.map((w) => w.id);
    const users = Object.fromEntries((await client.query('SELECT role, id FROM users')).rows.map((u) => [u.role, u.id]));
    if (residents.length === 0 || workshops.length === 0 || !users.SUPERVISOR) {
      throw new Error('Needs residents, workshops and the demo users (npm run db:seed:users).');
    }

    await client.query('BEGIN');

    // Point rules, in the role names routes/points.js uses.
    await client.query(`
      INSERT INTO point_rules (code, label, type, default_amount, max_amount, allowed_roles) VALUES
        ('CLASS_PARTICIPATION', 'Class participation', 'AWARD', 10, 20, '{education_staff,center_manager}'),
        ('WORKSHOP_EFFORT',     'Workshop effort',     'AWARD', 15, 25, '{workshop_trainer,center_manager}'),
        ('HELPING_OTHERS',      'Helping others',      'AWARD', 10, 15, '{education_staff,workshop_trainer,supervision_staff,center_manager}'),
        ('RULE_BREAK',          'Rule not respected',  'DEDUCTION', 10, 20, '{education_staff,workshop_trainer,supervision_staff,center_manager}')
      ON CONFLICT (code) DO NOTHING`);
    // Rewards catalogue, only if it is still empty.
    await client.query(`
      INSERT INTO rewards (name, description, cost_points, stock, created_by)
      SELECT * FROM (VALUES
        ('Extra phone call', 'One 10-minute call to family', 30, NULL::INTEGER, $1::INTEGER),
        ('Movie night', 'Choose the film for Friday night', 50, 10, $1),
        ('Sports kit', 'New football shirt', 120, 5, $1),
        ('Extra visit hour', 'One more hour at the next family visit', 150, NULL, $1)
      ) AS r(name, description, cost_points, stock, created_by)
      WHERE NOT EXISTS (SELECT 1 FROM rewards)`, [users.SUPERVISOR]);
    const rules = Object.fromEntries(
      (await client.query('SELECT code, id FROM point_rules')).rows.map((r) => [r.code, r.id])
    );

    const pick = (i) => residents[i % residents.length];
    // Spread over the days of this week so far (Monday = 0).
    const dayOffset = `(date_trunc('week', CURRENT_DATE) + ($1 || ' days')::INTERVAL + ($2 || ' hours')::INTERVAL)`;
    const today = new Date().getDay() === 0 ? 6 : new Date().getDay() - 1;
    const day = (i) => String(Math.min(i % 5, today));

    const awards = [
      ['CLASS_PARTICIPATION', 10, 'EDUCATOR', 'Answered every question in Arabic class'],
      ['WORKSHOP_EFFORT', 15, 'TRAINER', 'Finished the shelf on time'],
      ['HELPING_OTHERS', 10, 'SUPERVISION', 'Helped a new resident settle in'],
      ['CLASS_PARTICIPATION', 10, 'EDUCATOR', 'Presented the reading exercise'],
      ['WORKSHOP_EFFORT', 20, 'TRAINER', 'Safe tool handling all week'],
      ['HELPING_OTHERS', 10, 'EDUCATOR', 'Tidied the classroom without being asked']
    ];
    const pointsRole = { EDUCATOR: 'education_staff', TRAINER: 'workshop_trainer', SUPERVISION: 'supervision_staff' };
    for (const [i, [code, amount, role, reason]] of awards.entries()) {
      await client.query(
        `INSERT INTO point_transactions
           (resident_id, rule_id, type, amount, reason, status, created_by, created_by_role, approved_by, decided_at, created_at)
         VALUES ($3, $4, 'AWARD', $5, $6, 'APPROVED', $7, $8, $7, ${dayOffset}, ${dayOffset})`,
        [day(i), String(9 + i), pick(i), rules[code], amount, reason, users[role], pointsRole[role]]
      );
    }

    const incident = await client.query(
      `INSERT INTO incidents (resident_id, title, description, location, severity, status, reported_by, created_at)
       VALUES ($1, 'Argument over tools', 'Two residents argued over a saw; separated by the trainer.', 'Carpentry workshop', 'MEDIUM', 'OPEN', $2, NOW() - INTERVAL '1 day')
       RETURNING id`,
      [pick(3), users.TRAINER]
    );

    const deductions = [
      [pick(0), 20, 'EDUCATOR', 'Left class without permission', null],
      [pick(3), 10, 'TRAINER', 'Argument over tools in the workshop', incident.rows[0].id]
    ];
    for (const [i, [resident, amount, role, reason, incidentId]] of deductions.entries()) {
      await client.query(
        `INSERT INTO point_transactions
           (resident_id, rule_id, incident_id, type, amount, reason, status, created_by, created_by_role, created_at)
         VALUES ($1, $2, $3, 'DEDUCTION', $4, $5, 'PENDING', $6, $7, NOW() - ($8 || ' hours')::INTERVAL)`,
        [resident, rules.RULE_BREAK, incidentId, amount, reason, users[role], pointsRole[role], String(2 + i * 3)]
      );
    }

    // Enrol everyone, then one session per workshop on each weekday so far, with attendance.
    for (const [i, resident] of residents.entries()) {
      await client.query(
        `INSERT INTO workshop_enrollments (workshop_id, resident_id) VALUES ($1, $2)
         ON CONFLICT (workshop_id, resident_id) DO NOTHING`,
        [workshops[i % workshops.length], resident]
      );
    }
    for (let d = 0; d <= Math.min(today, 4); d += 1) {
      for (const workshop of workshops) {
        const session = await client.query(
          `INSERT INTO workshop_sessions (workshop_id, session_date, start_time, end_time, status)
           VALUES ($1, (date_trunc('week', CURRENT_DATE) + ($2 || ' days')::INTERVAL)::DATE, '09:00', '11:00',
                   CASE WHEN $2::INTEGER < $3 THEN 'CLOSED' ELSE 'OPEN' END)
           RETURNING id`,
          [workshop, String(d), today]
        );
        const enrolled = (await client.query(
          'SELECT resident_id FROM workshop_enrollments WHERE workshop_id = $1', [workshop]
        )).rows;
        for (const [k, { resident_id: resident }] of enrolled.entries()) {
          const present = (d + k + workshop) % 7 !== 0; // about 6 in 7 present
          // marked_at is built in SQL: converting the date in JavaScript shifts it by the time zone.
          await client.query(
            // Closed sessions also get an exit time: most stay until 11:00, some leave earlier.
            `INSERT INTO attendance (session_id, resident_id, present, method, marked_at, left_at, exit_method)
             SELECT $1, $2, $3, $4::TEXT, CASE WHEN $3 THEN s.session_date + TIME '09:05' END,
                    CASE WHEN $3 AND s.status = 'CLOSED' THEN s.session_date + TIME '11:00' - ($5 || ' minutes')::INTERVAL END,
                    CASE WHEN $3 AND s.status = 'CLOSED' THEN (CASE WHEN $5::INTEGER = 0 THEN 'SESSION_END' ELSE $4::TEXT END) END
             FROM workshop_sessions s WHERE s.id = $1`,
            [session.rows[0].id, resident, present, present ? (k % 2 ? 'MANUAL' : 'RFID') : null,
             String([0, 0, 25, 0, 50][(d + k) % 5])]
          );
        }
      }
    }

    // Balances and levels = sum of the approved transactions (migration 014).
    await client.query('SELECT points_recompute_balances()');

    await client.query('COMMIT');
    console.log('Demo data added.');
  } catch (error) {
    await client.query('ROLLBACK').catch(() => {});
    throw error;
  } finally {
    client.release();
    await pool.end();
  }
}

seed().catch((error) => {
  console.error('Seeding demo data failed:', error.message);
  process.exit(1);
});
