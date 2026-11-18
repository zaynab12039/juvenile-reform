
const pool = require('./db');

async function checkDatabase() {
  try {
    const workshops = await pool.query(`
      SELECT * FROM workshops ORDER BY id;
    `);

    const enrollments = await pool.query(`
      SELECT * FROM workshop_enrollments ORDER BY id;
    `);

    console.log('\n========== WORKSHOPS ==========');
    console.table(workshops.rows);

    console.log('\n======= WORKSHOP ENROLLMENTS =======');
    console.table(enrollments.rows);

  } catch (error) {
    console.error('Database error:', error.message);
  } finally {
    await pool.end();
  }
}

checkDatabase();
