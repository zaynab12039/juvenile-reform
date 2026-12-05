// End-to-end API tests: security rules first, then the main flows of each module.
// Run on a database prepared with `npm run db:setup` (CI does it on an empty PostgreSQL).
const { test, before, after, describe } = require('node:test');
const assert = require('node:assert/strict');
const crypto = require('node:crypto');
const { startServer, client, pool } = require('./helpers');

let server;
let api;
const tokens = {};

before(async () => {
  server = await startServer();
  api = client(server.base);
  for (const who of ['admin', 'supervisor', 'medical', 'educator', 'trainer', 'social', 'supervision']) {
    tokens[who] = await api.login(who);
  }
});

after(async () => {
  server?.stop();
  await pool.end();
});

describe('authentication', () => {
  test('health check is public', async () => {
    assert.equal((await api.call('GET', '/health')).status, 200);
  });

  test('wrong password is refused with the same message as an unknown email', async () => {
    const wrong = await api.call('POST', '/auth/login', { body: { email: 'trainer@renova.demo', password: 'not-the-password' } });
    const unknown = await api.call('POST', '/auth/login', { body: { email: 'nobody@renova.demo', password: 'not-the-password' } });
    assert.equal(wrong.status, 401);
    assert.equal(unknown.status, 401);
    assert.equal(wrong.data.message, unknown.data.message);
  });

  test('roles that see sensitive data must pass the authenticator step', async () => {
    const res = await api.call('POST', '/auth/login', { body: { email: 'medical@renova.demo', password: process.env.SEED_PASSWORD || 'Demo2026!' } });
    assert.equal(res.status, 200);
    assert.equal(res.data.accessToken, undefined);
    assert.ok(res.data.mfaToken);
  });

  test('a forged token is refused', async () => {
    const forged = 'eyJhbGciOiJIUzI1NiJ9.eyJyb2xlIjoiQURNSU4iLCJzdWIiOiIxIiwidHlwIjoiYWNjZXNzIn0.' + 'x'.repeat(43);
    assert.equal((await api.call('GET', '/staff', { token: forged })).status, 401);
  });
});

describe('every module needs a signed-in user', () => {
  const routes = [
    '/residents', '/workshops', '/rfid/cards', '/medical/residents', '/alerts', '/family/requests',
    '/audit-logs', '/reports', '/staff', '/departments', '/incidents', '/education/classes', '/social/cases', '/point-rules',
  ];
  for (const route of routes) {
    test(`GET ${route} without a token is 401`, async () => {
      assert.equal((await api.call('GET', route)).status, 401);
    });
  }
});

describe('role checks', () => {
  const forbidden = [
    ['educator', '/staff'], ['educator', '/audit-logs'], ['educator', '/social/cases'], ['educator', '/rfid/cards'],
    ['trainer', '/education/classes'], ['trainer', '/medical/residents'], ['social', '/incidents'],
    ['admin', '/social/cases'], ['supervision', '/reports'],
  ];
  for (const [who, route] of forbidden) {
    test(`${who} cannot open ${route}`, async () => {
      assert.equal((await api.call('GET', route, { token: tokens[who] })).status, 403);
    });
  }

  test('the supervisor cannot create an administrator account', async () => {
    const res = await api.call('POST', '/staff', { token: tokens.supervisor, body: { name: 'X', email: 'x.test@renova.demo', role: 'ADMIN' } });
    assert.equal(res.status, 403);
  });
});

describe('audit log', () => {
  test('rows cannot be changed or deleted, even directly in the database', async () => {
    await assert.rejects(pool.query("UPDATE audit_logs SET action = 'HIDDEN' WHERE id = (SELECT MIN(id) FROM audit_logs)"));
    await assert.rejects(pool.query('DELETE FROM audit_logs'));
  });

  test('the hash chain is intact', async () => {
    const res = await api.call('GET', '/audit-logs/verify', { token: tokens.supervisor });
    assert.equal(res.status, 200);
    assert.equal(res.data.ok, true);
    assert.ok(res.data.checked > 0);
  });
});

describe('RFID', () => {
  test('a reader with its device key records a scan, only for itself', async () => {
    const key = crypto.randomBytes(24).toString('base64url');
    const hash = crypto.createHash('sha256').update(key).digest('hex');
    await pool.query("UPDATE iot_devices SET api_key_hash = $1 WHERE reader_code = 'WS-02'", [hash]);
    const own = await api.call('POST', '/rfid/scan', { headers: { 'X-Device-Key': key }, body: { uid: '32D0FA06', reader_code: 'WS-02' } });
    assert.equal(own.status, 200);
    // The card is known: the scan is saved; GRANTED or DENIED then depends on today's session.
    assert.notEqual(own.data.reason, 'UNKNOWN_CARD');
    const other = await api.call('POST', '/rfid/scan', { headers: { 'X-Device-Key': key }, body: { uid: '32D0FA06', reader_code: 'WS-03' } });
    assert.equal(other.status, 403);
    const wrongKey = await api.call('POST', '/rfid/scan', { headers: { 'X-Device-Key': 'wrong' }, body: { uid: '32D0FA06', reader_code: 'WS-02' } });
    assert.equal(wrongKey.status, 401);
  });

  test('a UID printed with spaces or in lower case matches the stored card', async () => {
    const res = await api.call('POST', '/rfid/scan', { token: tokens.admin, body: { uid: ' 32 d0 fa 06 ', reader_code: 'WS-02' } });
    assert.equal(res.status, 200);
    assert.notEqual(res.data.reason, 'UNKNOWN_CARD');
    assert.equal(res.data.log.uid, '32D0FA06');
  });
});

describe('workshop attendance', () => {
  test('a valid card that does not count for the workshop is denied with the reason', async () => {
    const scan = (uid, reader) => api.call('POST', '/rfid/scan', { token: tokens.admin, body: { uid, reader_code: reader } });
    // Card 073F2307 is resident 14, enrolled in Electrical basics (WS-03), not Carpentry (WS-02).
    const notEnrolled = await scan('073F2307', 'WS-02');
    assert.deepEqual([notEnrolled.data.access, notEnrolled.data.reason, notEnrolled.data.workshop.status], ['DENIED', 'NOT_ENROLLED', 'NOT_ENROLLED']);
    assert.equal(notEnrolled.data.log.access_result, 'DENIED');
    // No workshop uses the panic button's code as its reader.
    const noWorkshop = await scan('073F2307', 'PANIC-01');
    assert.deepEqual([noWorkshop.data.access, noWorkshop.data.reason], ['DENIED', 'NO_WORKSHOP']);
    // Cooking (WS-04) with no session open today (the demo data opens one on weekdays: closed for the test).
    // Resident 22 gets a temporary card.
    await pool.query("INSERT INTO rfid_cards (uid, resident_id) VALUES ('TEST0022', 22) ON CONFLICT DO NOTHING");
    const reopen = (await pool.query(`
      UPDATE workshop_sessions s SET status = 'CLOSED' FROM workshops w
      WHERE w.id = s.workshop_id AND w.reader_code = 'WS-04' AND s.session_date = CURRENT_DATE AND s.status = 'OPEN'
      RETURNING s.id`)).rows.map((r) => r.id);
    const noSession = await scan('TEST0022', 'WS-04');
    await pool.query("UPDATE workshop_sessions SET status = 'OPEN' WHERE id = ANY($1::INT[])", [reopen]);
    await pool.query("DELETE FROM access_logs WHERE uid = 'TEST0022'");
    await pool.query("DELETE FROM rfid_cards WHERE uid = 'TEST0022'");
    assert.deepEqual([noSession.data.access, noSession.data.workshop.status, noSession.data.workshop.name], ['DENIED', 'NO_SESSION', 'Cooking']);
    // An unknown card has no workshop result.
    assert.equal((await scan('FFFFFFFF', 'WS-02')).data.workshop, null);
  });

  test('first badge scan is the entry, a later one the exit; closing sets the exit of those still inside', async () => {
    const workshops = await api.call('GET', '/workshops', { token: tokens.trainer });
    const carpentry = workshops.data.find((w) => w.reader === 'WS-02');
    // Today's session (the demo data may already have opened it), with residents 9 and 40 not yet marked.
    const opened = await api.call('POST', `/workshops/${carpentry.id}/sessions`, { token: tokens.trainer });
    assert.ok([201, 409].includes(opened.status));
    const sessionId = opened.data.session?.id
      ?? (await api.call('GET', `/workshops/${carpentry.id}/attendance`, { token: tokens.trainer })).data.session.id;
    await pool.query('DELETE FROM attendance WHERE session_id = $1 AND resident_id IN (9, 40)', [sessionId]);
    const rowOf = async (id) => (await api.call('GET', `/workshops/${carpentry.id}/attendance`, { token: tokens.trainer }))
      .data.rows.find((r) => r.residentId === id);

    // Resident 9 has card 32D0FA06 (seed-base.js); resident 40 is ticked by hand.
    const scan = await api.call('POST', '/rfid/scan', { token: tokens.trainer, body: { uid: '32D0FA06', reader_code: 'WS-02' } });
    assert.deepEqual([scan.data.workshop.status, scan.data.workshop.name], ['RECORDED', 'Carpentry']);
    const saved = await pool.query('SELECT method FROM attendance WHERE session_id = $1 AND resident_id = 9', [sessionId]);
    assert.equal(saved.rows[0]?.method, 'RFID', 'recorded by the scan itself, before any page refresh');
    let row = await rowOf(9);
    assert.deepEqual([row.present, row.method, row.exitTime], [true, 'RFID', null]);

    // Two minutes later (moved back in the database), the same badge again = exit.
    await pool.query("UPDATE attendance SET marked_at = marked_at - INTERVAL '2 minutes' WHERE session_id = $1 AND resident_id = 9", [sessionId]);
    await api.call('POST', '/rfid/scan', { token: tokens.trainer, body: { uid: '32D0FA06', reader_code: 'WS-02' } });
    row = await rowOf(9);
    assert.equal(row.exitMethod, 'RFID');
    assert.ok(row.minutes >= 1 && row.minutes <= 3, `minutes = ${row.minutes}`);

    const times = `/workshops/sessions/${sessionId}/attendance/40/times`;
    assert.equal((await api.call('PATCH', times, { token: tokens.trainer, body: { exit: '10:00' } })).status, 400, 'not present yet');
    await api.call('PUT', `/workshops/sessions/${sessionId}/attendance/40`, { token: tokens.trainer, body: { present: true } });
    const entry = (await rowOf(40)).time;
    assert.equal((await api.call('PATCH', times, { token: tokens.trainer, body: { exit: '00:00' } })).status, 400, 'exit before entry');

    const closing = await api.call('PATCH', `/workshops/sessions/${sessionId}/close`, { token: tokens.trainer });
    assert.equal(closing.status, 200);
    assert.equal((await api.call('PATCH', `/workshops/sessions/${sessionId}/close`, { token: tokens.trainer })).status, 409, 'closed once');
    const closed = await pool.query('SELECT resident_id, exit_method FROM attendance WHERE session_id = $1 AND resident_id IN (9, 40) ORDER BY resident_id', [sessionId]);
    assert.deepEqual(closed.rows.map((r) => r.exit_method), ['RFID', 'SESSION_END']);
    assert.ok(entry);
    assert.equal((await api.call('PATCH', times, { token: tokens.trainer, body: { entry } })).status, 409, 'locked once closed');
  });
});

describe('workshop effort points (rule B)', () => {
  test('closing a session gives 15 points from 80 % of the planned time, 8 from 50 %, none below', async () => {
    const list = (await api.call('GET', '/workshops', { token: tokens.trainer })).data;
    const electrical = list.find((w) => w.reader === 'WS-03');
    const opened = await api.call('POST', `/workshops/${electrical.id}/sessions`, { token: tokens.trainer });
    const sessionId = opened.data.session?.id
      ?? (await api.call('GET', `/workshops/${electrical.id}/attendance`, { token: tokens.trainer })).data.session.id;

    // Planned 09:00–11:00 (120 min). 14: 09:05–10:55 = 92 %; 47: 08:30–10:00 = 50 % (before 09:00 does not count);
    // 22 (enrolled for the test): 09:00–09:50 = 42 %.
    await pool.query("UPDATE workshop_sessions SET start_time = '09:00', end_time = '11:00' WHERE id = $1", [sessionId]);
    await pool.query('INSERT INTO workshop_enrollments (workshop_id, resident_id) VALUES ($1, 22) ON CONFLICT DO NOTHING', [electrical.id]);
    await pool.query('DELETE FROM attendance WHERE session_id = $1', [sessionId]);
    await pool.query(`
      INSERT INTO attendance (session_id, resident_id, present, method, marked_at, left_at, exit_method)
      SELECT $1, v.rid, TRUE, 'MANUAL', s.session_date + v.a::TIME, s.session_date + v.b::TIME, 'MANUAL'
      FROM workshop_sessions s, (VALUES (14, '09:05', '10:55'), (47, '08:30', '10:00'), (22, '09:00', '09:50')) v(rid, a, b)
      WHERE s.id = $1`, [sessionId]);
    const balance = async (id) => (await pool.query('SELECT points FROM residents WHERE id = $1', [id])).rows[0].points;
    const before = { 14: await balance(14), 47: await balance(47), 22: await balance(22) };

    const closed = await api.call('PATCH', `/workshops/sessions/${sessionId}/close`, { token: tokens.trainer });
    assert.equal(closed.status, 200);
    const by = Object.fromEntries(closed.data.awards.map((a) => [a.residentId, a]));
    assert.deepEqual([by[14].points, by[47].points, by[22].points], [15, 8, 0]);
    assert.deepEqual([by[14].percent, by[47].percent, by[22].percent], [92, 50, 42]);
    assert.deepEqual([await balance(14) - before[14], await balance(47) - before[47], await balance(22) - before[22]], [15, 8, 0]);

    const tx = (await pool.query(
      `SELECT t.reason FROM point_transactions t JOIN attendance a ON a.id = t.attendance_id
       WHERE a.session_id = $1 AND a.resident_id = 14`, [sessionId])).rows;
    assert.equal(tx.length, 1);
    assert.match(tx[0].reason, /09:05–10:55 · 1 h 50 \(92 % of the session\)/);

    const sheet = (await api.call('GET', `/workshops/${electrical.id}/attendance?session=${sessionId}`, { token: tokens.trainer })).data.rows;
    assert.equal(sheet.find((r) => r.residentId === 47).points, 8);
  });

  test('every balance equals the sum of its approved transactions', async () => {
    const wrong = await pool.query('SELECT id FROM residents WHERE points <> points_ledger_sum(id)');
    assert.deepEqual(wrong.rows, []);
  });
});

describe('workshops', () => {
  test('a trainer records only in their own workshops and cannot manage workshops', async () => {
    const list = (await api.call('GET', '/workshops', { token: tokens.trainer })).data;
    const own = list.find((w) => w.reader === 'WS-02');
    const other = list.find((w) => w.reader === 'WS-04'); // Cooking: trainer without an account
    assert.deepEqual([own.canRecord, other.canRecord, own.canManage], [true, false, false]);
    assert.equal((await api.call('POST', `/workshops/${other.id}/sessions`, { token: tokens.trainer })).status, 403);
    assert.equal((await api.call('POST', `/workshops/${other.id}/skills`, { token: tokens.trainer, body: { name: 'X' } })).status, 403);
    assert.equal((await api.call('POST', `/workshops/${own.id}/enroll`, { token: tokens.trainer, body: { resident_id: 22 } })).status, 403);
    assert.equal((await api.call('POST', '/workshops', { token: tokens.trainer, body: {} })).status, 403);
  });

  test('the supervisor creates a workshop for a trainer account, enrolls, and cannot delete one with history', async () => {
    const trainers = (await api.call('GET', '/workshops/trainers', { token: tokens.supervisor })).data.trainers;
    const body = { name: 'Gardening', schedule: 'Tue · 14:00 – 15:00', room: 'G1', reader_code: 'WS-05', trainer_id: trainers[0].id };
    assert.equal((await api.call('POST', '/workshops', { token: tokens.supervisor, body: { ...body, trainer_id: 1 } })).status, 400, 'not a trainer');
    const created = await api.call('POST', '/workshops', { token: tokens.supervisor, body });
    assert.equal(created.status, 201);
    assert.equal(created.data.workshop.trainer, trainers[0].name);
    const id = created.data.workshop.id;

    assert.equal((await api.call('POST', `/workshops/${id}/enroll`, { token: tokens.supervisor, body: { resident_id: 22 } })).status, 201);
    assert.equal((await api.call('POST', `/workshops/${id}/enroll`, { token: tokens.supervisor, body: { resident_id: 22 } })).status, 409);
    const enrolled = await api.call('GET', `/workshops/${id}/enrollments`, { token: tokens.trainer });
    assert.deepEqual(enrolled.data.residents.map((r) => r.id), [22]);
    assert.equal((await api.call('DELETE', `/workshops/${id}`, { token: tokens.supervisor })).status, 409, 'still enrolled');
    assert.equal((await api.call('DELETE', `/workshops/${id}/enroll/22`, { token: tokens.supervisor })).status, 200);
    assert.equal((await api.call('DELETE', `/workshops/${id}`, { token: tokens.supervisor })).status, 200);

    const carpentry = (await api.call('GET', '/workshops', { token: tokens.supervisor })).data.find((w) => w.reader === 'WS-02');
    await pool.query('DELETE FROM workshop_enrollments WHERE workshop_id = $1', [carpentry.id]);
    assert.equal((await api.call('DELETE', `/workshops/${carpentry.id}`, { token: tokens.supervisor })).status, 409, 'has sessions');
    await pool.query('INSERT INTO workshop_enrollments (workshop_id, resident_id) VALUES ($1, 9), ($1, 40)', [carpentry.id]);

    const actions = (await pool.query(
      "SELECT action FROM audit_logs WHERE entity_type = 'workshop' AND entity_id = $1 ORDER BY id", [id])).rows.map((r) => r.action);
    assert.deepEqual(actions, ['WORKSHOP_CREATED', 'WORKSHOP_ENROLLED', 'WORKSHOP_UNENROLLED', 'WORKSHOP_DELETED']);
  });
});

describe('incidents', () => {
  test('reported by staff, reviewed and closed by the supervisor with a decision note', async () => {
    const created = await api.call('POST', '/incidents', {
      token: tokens.supervision,
      body: { residentId: 9, title: 'Late return', severity: 'LOW', description: 'Came back late from recreation.' },
    });
    assert.equal(created.status, 201);
    const id = created.data.incident.id;
    assert.equal((await api.call('PATCH', `/incidents/${id}/status`, { token: tokens.educator, body: { status: 'CLOSED', note: 'x' } })).status, 403);
    assert.equal((await api.call('PATCH', `/incidents/${id}/status`, { token: tokens.supervisor, body: { status: 'CLOSED' } })).status, 400);
    const closed = await api.call('PATCH', `/incidents/${id}/status`, { token: tokens.supervisor, body: { status: 'CLOSED', note: 'Talked with him.' } });
    assert.equal(closed.status, 200);
    assert.equal(closed.data.incident.status, 'CLOSED');
  });

  test('the person who reported an incident cannot close it', async () => {
    const created = await api.call('POST', '/incidents', {
      token: tokens.supervisor,
      body: { residentId: 14, title: 'Own report', severity: 'LOW', description: 'Reported by the supervisor.' },
    });
    const res = await api.call('PATCH', `/incidents/${created.data.incident.id}/status`, { token: tokens.supervisor, body: { status: 'CLOSED', note: 'done' } });
    assert.equal(res.status, 403);
  });
});

describe('education', () => {
  test('the teacher records attendance and a grade out of 20', async () => {
    const classes = await api.call('GET', '/education/classes', { token: tokens.educator });
    const own = classes.data.classes.find((c) => c.canRecord && c.studentCount > 0);
    assert.ok(own, 'the demo educator teaches a class');
    const detail = await api.call('GET', `/education/classes/${own.id}`, { token: tokens.educator });
    const present = Object.fromEntries(detail.data.students.map((s) => [s.id, true]));
    assert.equal((await api.call('PUT', `/education/classes/${own.id}/attendance`, { token: tokens.educator, body: { date: detail.data.date, present } })).status, 200);
    const residentId = detail.data.students[0].id;
    assert.equal((await api.call('POST', `/education/classes/${own.id}/results`, { token: tokens.educator, body: { residentId, assessment: 'Test', score: 21 } })).status, 400);
    assert.equal((await api.call('POST', `/education/classes/${own.id}/results`, { token: tokens.educator, body: { residentId, assessment: 'Test', score: 14.5 } })).status, 201);
  });
});

describe('social follow-up', () => {
  test('a social worker sees only the cases assigned to them', async () => {
    const mine = await api.call('GET', '/social/cases', { token: tokens.social });
    const all = await api.call('GET', '/social/cases', { token: tokens.supervisor });
    assert.equal(mine.status, 200);
    assert.ok(mine.data.cases.length < all.data.cases.length);
    const notMine = all.data.cases.find((c) => !mine.data.cases.some((m) => m.residentId === c.residentId));
    assert.equal((await api.call('GET', `/social/cases/${notMine.residentId}`, { token: tokens.social })).status, 404);
  });
});

describe('AI early warning', () => {
  test('scores every active resident with reasons, for allowed roles only', async () => {
    const res = await api.call('GET', '/risk', { token: tokens.social });
    assert.equal(res.status, 200);
    assert.ok(res.data.residents.length > 0);
    for (const r of res.data.residents) {
      assert.ok(r.score >= 0 && r.score <= 100);
      assert.ok(['LOW', 'WATCH', 'HIGH'].includes(r.level));
      assert.ok(Array.isArray(r.reasons));
    }
    const scores = res.data.residents.map((r) => r.score);
    assert.deepEqual(scores, [...scores].sort((a, b) => b - a));
    assert.equal((await api.call('GET', '/risk', { token: tokens.trainer })).status, 403);
    assert.equal((await api.call('GET', '/risk', { token: tokens.medical })).status, 403);
  });

  test('a review is stored with the score and logged; a bad decision is refused', async () => {
    const { data } = await api.call('GET', '/risk', { token: tokens.supervisor });
    const target = data.residents[0];
    const bad = await api.call('POST', `/risk/${target.residentId}/review`, { token: tokens.supervisor, body: { decision: 'PUNISH' } });
    assert.equal(bad.status, 400);
    const ok = await api.call('POST', `/risk/${target.residentId}/review`, { token: tokens.supervisor, body: { decision: 'FOLLOW_UP', note: 'Meeting on Monday' } });
    assert.equal(ok.status, 201);
    assert.equal(ok.data.review.score, target.score);
    const after = await api.call('GET', '/risk', { token: tokens.supervisor });
    assert.equal(after.data.residents.find((r) => r.residentId === target.residentId).lastReview.decision, 'FOLLOW_UP');
    const logged = await pool.query(`SELECT 1 FROM audit_logs WHERE action = 'RISK_REVIEWED' AND entity_id = $1`, [target.residentId]);
    assert.equal(logged.rowCount, 1);
  });

  test('the model stays near the prior with little data and learns from a clear signal', () => {
    const { train, PRIOR } = require('../routes/risk');
    const zero = { pointsDrop: 0, deductions: 0, incidents: 0, infirmary: 0, absenceRate: 0 };
    assert.deepEqual(train([]), PRIOR);
    const samples = [];
    for (let i = 0; i < 200; i += 1) {
      samples.push({ x: { ...zero, incidents: 2 }, y: 1 });
      samples.push({ x: zero, y: 0 });
    }
    const w = train(samples);
    assert.ok(w.incidents > PRIOR.incidents);
    for (const f of Object.keys(zero)) assert.ok(w[f] >= 0);
  });
});

describe('PDF report', () => {
  test('generates a real PDF and returns the same bytes with their sha256', async () => {
    const created = await api.call('POST', '/reports/resident/9', {
      token: tokens.social,
      body: { from: '2026-11-01', to: '2026-11-30', sections: ['admin', 'workshops', 'points', 'incidents'] },
    });
    assert.equal(created.status, 201);
    const pdf = await api.call('GET', `/reports/${created.data.report.id}/pdf`, { token: tokens.social });
    assert.equal(pdf.status, 200);
    assert.equal(pdf.data.subarray(0, 5).toString(), '%PDF-');
    assert.equal(crypto.createHash('sha256').update(pdf.data).digest('hex'), pdf.headers.get('x-report-sha256'));
  });
});

describe('staff accounts', () => {
  test('a new account opens only through its one-time invitation link', async () => {
    const created = await api.call('POST', '/staff', {
      token: tokens.supervisor,
      body: { name: 'New Teacher', email: `teacher.${Date.now()}@renova.demo`, role: 'EDUCATOR' },
    });
    assert.equal(created.status, 201);
    const token = created.data.inviteUrl.split('token=')[1];
    assert.equal((await api.call('POST', '/auth/invite', { body: { token, password: 'short' } })).status, 400);
    assert.equal((await api.call('POST', '/auth/invite', { body: { token, password: 'A-long-test-password' } })).status, 200);
    assert.equal((await api.call('POST', '/auth/invite', { body: { token, password: 'A-long-test-password' } })).status, 404);
    const login = await api.call('POST', '/auth/login', { body: { email: created.data.staff.email, password: 'A-long-test-password' } });
    assert.equal(login.status, 200);
  });
});
