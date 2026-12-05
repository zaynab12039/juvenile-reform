// Adds the demo rewards catalogue to a database that has none yet.
// For databases where db:seed:demo was skipped because they already had point transactions.
// Usage: npm run db:seed:rewards   (does nothing if any reward exists)
const pool = require('../db');

async function seed() {
  try {
    const supervisor = (await pool.query(
      "SELECT id FROM users WHERE role = 'SUPERVISOR' ORDER BY id LIMIT 1"
    )).rows[0];
    if (!supervisor) throw new Error('No supervisor account: run npm run db:seed:users first.');

    const result = await pool.query(`
      INSERT INTO rewards (name, description, cost_points, stock, created_by)
      SELECT * FROM (VALUES
        ('Extra phone call', 'One 10-minute call to family', 30, NULL::INTEGER, $1::INTEGER),
        ('Movie night', 'Choose the film for Friday night', 50, 10, $1),
        ('Sports kit', 'New football shirt', 120, 5, $1),
        ('Extra visit hour', 'One more hour at the next family visit', 150, NULL, $1)
      ) AS r(name, description, cost_points, stock, created_by)
      WHERE NOT EXISTS (SELECT 1 FROM rewards)`, [supervisor.id]);

    console.log(result.rowCount
      ? `Added ${result.rowCount} rewards to the catalogue.`
      : 'The rewards catalogue already has rewards: nothing added.');
  } finally {
    await pool.end();
  }
}

seed().catch((error) => {
  console.error('Seeding rewards failed:', error.message);
  process.exit(1);
});
