// AI early warning (sprint 4). Flags residents whose points drop while incidents and infirmary
// visits rise, so the psychologist or social worker can step in early. It only suggests:
// a person reviews each flag and records a decision (logged in the audit chain).
//
//   GET  /api/risk                       score, level and reasons for every active resident
//   GET  /api/risk/model                 the trained weights and how much data they came from
//   POST /api/risk/:residentId/review    { decision, note? }
//
// The model is a logistic regression trained locally on the center's own history: no data
// leaves the server. For each weekly reference date over the last 26 weeks we compute the
// features below and the label "an incident or an approved deduction in the next 14 days".
// The weights are pulled toward expert prior weights (L2 to the prior), so with little history
// the model stays close to the prior and moves away from it as data accumulates.

const express = require('express');
const pool = require('../db');
const audit = require('../audit');
const { requireAuth, requireRole } = require('../middleware/auth');

const router = express.Router();
router.use(requireAuth, requireRole('ADMIN', 'SUPERVISOR', 'SOCIAL_WORKER'));

const FEATURES = ['pointsDrop', 'deductions', 'incidents', 'infirmary', 'absenceRate'];
// Expert prior: bias and one weight per feature (pointsDrop is counted in tens of points).
const PRIOR = { bias: -2.5, pointsDrop: 0.8, deductions: 0.5, incidents: 0.8, infirmary: 0.4, absenceRate: 2.0 };
const LAMBDA = 30;          // strength of the pull toward the prior
const WEEKS = 26;           // training history
const HORIZON_DAYS = 14;    // label window
const CACHE_MS = 10 * 60 * 1000;
const LEVELS = [{ min: 60, level: 'HIGH' }, { min: 35, level: 'WATCH' }, { min: 0, level: 'LOW' }];
const DECISIONS = ['NO_ACTION', 'FOLLOW_UP', 'REFERRED'];

// Points earned through behavior: awards minus deductions. Redemptions in the shop and
// manual adjustments (such as opening balances) are not behavior, so they are left out.
const SIGNED = `CASE WHEN type = 'AWARD' THEN amount WHEN type = 'DEDUCTION' THEN -amount ELSE 0 END`;

// Features of every active resident at the end of day $1. Windows: 14 days for points, 28 for the rest.
const FEATURE_SQL = `
SELECT r.id, r.name, r.department,
  COALESCE((SELECT SUM(${SIGNED}) FROM point_transactions p WHERE p.resident_id = r.id AND p.status = 'APPROVED'
            AND p.created_at::date > $1::date - 14 AND p.created_at::date <= $1::date), 0)::int AS recent_points,
  COALESCE((SELECT SUM(${SIGNED}) FROM point_transactions p WHERE p.resident_id = r.id AND p.status = 'APPROVED'
            AND p.created_at::date > $1::date - 28 AND p.created_at::date <= $1::date - 14), 0)::int AS previous_points,
  (SELECT COUNT(*) FROM point_transactions p WHERE p.resident_id = r.id AND p.status = 'APPROVED' AND p.type = 'DEDUCTION'
            AND p.created_at::date > $1::date - 28 AND p.created_at::date <= $1::date)::int AS deductions,
  (SELECT COUNT(*) FROM incidents i WHERE i.resident_id = r.id
            AND i.created_at::date > $1::date - 28 AND i.created_at::date <= $1::date)::int AS incident_count,
  (SELECT COALESCE(SUM(CASE i.severity WHEN 'HIGH' THEN 3 WHEN 'MEDIUM' THEN 2 ELSE 1 END), 0) FROM incidents i WHERE i.resident_id = r.id
            AND i.created_at::date > $1::date - 28 AND i.created_at::date <= $1::date)::int AS incident_weight,
  (SELECT COUNT(*) FROM medical_consultations m WHERE m.resident_id = r.id
            AND m.consulted_on > $1::date - 28 AND m.consulted_on <= $1::date)::int AS infirmary,
  (SELECT COUNT(*) FILTER (WHERE NOT present) FROM (
      SELECT a.present FROM attendance a JOIN workshop_sessions s ON s.id = a.session_id
       WHERE a.resident_id = r.id AND s.session_date > $1::date - 28 AND s.session_date <= $1::date
      UNION ALL
      SELECT c.present FROM class_attendance c JOIN class_sessions cs ON cs.id = c.session_id
       WHERE c.resident_id = r.id AND cs.session_date > $1::date - 28 AND cs.session_date <= $1::date) x)::int AS absences,
  (SELECT COUNT(*) FROM (
      SELECT 1 FROM attendance a JOIN workshop_sessions s ON s.id = a.session_id
       WHERE a.resident_id = r.id AND s.session_date > $1::date - 28 AND s.session_date <= $1::date
      UNION ALL
      SELECT 1 FROM class_attendance c JOIN class_sessions cs ON cs.id = c.session_id
       WHERE c.resident_id = r.id AND cs.session_date > $1::date - 28 AND cs.session_date <= $1::date) x)::int AS sessions
FROM residents r
WHERE r.status = 'Active' AND (r.admitted_at IS NULL OR r.admitted_at <= $1::date)
ORDER BY r.id`;

// Did the resident have an incident or an approved deduction in (t, t + 14 days]?
const LABEL_SQL = `
SELECT r.id,
  (EXISTS (SELECT 1 FROM incidents i WHERE i.resident_id = r.id
            AND i.created_at::date > $1::date AND i.created_at::date <= $1::date + ${HORIZON_DAYS})
   OR EXISTS (SELECT 1 FROM point_transactions p WHERE p.resident_id = r.id AND p.status = 'APPROVED' AND p.type = 'DEDUCTION'
            AND p.created_at::date > $1::date AND p.created_at::date <= $1::date + ${HORIZON_DAYS})) AS label
FROM residents r WHERE r.status = 'Active' AND (r.admitted_at IS NULL OR r.admitted_at <= $1::date)`;

const vector = (row) => ({
    pointsDrop: Math.max(0, row.previous_points - row.recent_points) / 10,
    deductions: row.deductions,
    incidents: row.incident_weight,
    infirmary: row.infirmary,
    absenceRate: row.sessions ? row.absences / row.sessions : 0
});

const sigmoid = (z) => 1 / (1 + Math.exp(-z));
const linear = (w, x) => FEATURES.reduce((z, f) => z + w[f] * x[f], w.bias);

// Gradient descent on: sum of log-losses + LAMBDA/2 * ||w - PRIOR||^2, feature weights kept >= 0.
// Exported for the tests.
function train(samples, { iterations = 400, rate = 0.5 } = {}) {
    const w = { ...PRIOR };
    if (!samples.length) return w;
    const scale = 1 / (samples.length + LAMBDA);
    for (let it = 0; it < iterations; it += 1) {
        const grad = Object.fromEntries(['bias', ...FEATURES].map((k) => [k, LAMBDA * (w[k] - PRIOR[k])]));
        for (const { x, y } of samples) {
            const err = sigmoid(linear(w, x)) - y;
            grad.bias += err;
            for (const f of FEATURES) grad[f] += err * x[f];
        }
        for (const k of Object.keys(grad)) w[k] -= rate * scale * grad[k];
        // Each signal can only raise the risk (more incidents never makes a resident safer).
        for (const f of FEATURES) w[f] = Math.max(0, w[f]);
    }
    return w;
}

const isoDay = (d) => d.toISOString().slice(0, 10);
const today = async () => (await pool.query("SELECT to_char(CURRENT_DATE, 'YYYY-MM-DD') AS d")).rows[0].d;

let cache = null;
async function model() {
    if (cache && Date.now() - cache.at < CACHE_MS) return cache.model;
    const now = new Date(`${await today()}T12:00:00Z`);
    const samples = [];
    for (let k = 1; k <= WEEKS; k += 1) {
        const t = new Date(now);
        t.setUTCDate(t.getUTCDate() - HORIZON_DAYS - 7 * (k - 1));
        const day = isoDay(t);
        const [features, labels] = await Promise.all([pool.query(FEATURE_SQL, [day]), pool.query(LABEL_SQL, [day])]);
        const byId = new Map(labels.rows.map((l) => [l.id, l.label ? 1 : 0]));
        for (const row of features.rows) samples.push({ x: vector(row), y: byId.get(row.id) ?? 0 });
    }
    const weights = train(samples);
    const result = {
        weights: Object.fromEntries(Object.entries(weights).map(([k, v]) => [k, Number(v.toFixed(3))])),
        prior: PRIOR,
        trainedOn: { windows: samples.length, positives: samples.filter((s) => s.y).length, weeks: WEEKS, horizonDays: HORIZON_DAYS },
        trainedAt: new Date().toISOString()
    };
    cache = { at: Date.now(), model: result };
    return result;
}

const REASONS = {
    pointsDrop: (r) => `Points earned fell from ${r.previous_points} to ${r.recent_points} (14 days vs the 14 before)`,
    deductions: (r) => `${r.deductions} approved point deduction${r.deductions > 1 ? 's' : ''} in 28 days`,
    incidents: (r) => `${r.incident_count} incident${r.incident_count > 1 ? 's' : ''} reported in 28 days`,
    infirmary: (r) => `${r.infirmary} infirmary visit${r.infirmary > 1 ? 's' : ''} in 28 days`,
    absenceRate: (r) => `Missed ${r.absences} of ${r.sessions} workshop and class sessions in 28 days`
};

function score(row, weights) {
    const x = vector(row);
    const value = Math.round(100 * sigmoid(linear(weights, x)));
    const reasons = FEATURES
        .map((f) => ({ feature: f, contribution: weights[f] * x[f] }))
        .filter((c) => c.contribution >= 0.2)
        .sort((a, b) => b.contribution - a.contribution)
        .slice(0, 3)
        .map((c) => ({ feature: c.feature, text: REASONS[c.feature](row), weight: Number(c.contribution.toFixed(2)) }));
    return { score: value, level: LEVELS.find((l) => value >= l.min).level, reasons, features: x };
}

const fail = (res, error) => {
    console.error('Risk error:', error.message);
    res.status(500).json({ message: 'Something went wrong. Try again.' });
};

router.get('/model', async (req, res) => {
    try { res.json(await model()); } catch (error) { fail(res, error); }
});

router.get('/', async (req, res) => {
    try {
        const m = await model();
        const [features, reviews] = await Promise.all([
            pool.query(FEATURE_SQL, [await today()]),
            pool.query(`SELECT DISTINCT ON (rv.resident_id) rv.resident_id, rv.decision, rv.note, rv.score, rv.created_at, u.name AS reviewer
                          FROM risk_reviews rv LEFT JOIN users u ON u.id = rv.reviewed_by
                         ORDER BY rv.resident_id, rv.created_at DESC`)
        ]);
        const lastReview = new Map(reviews.rows.map((r) => [r.resident_id, {
            decision: r.decision, note: r.note, score: r.score, at: r.created_at, by: r.reviewer
        }]));
        const residents = features.rows
            .map((row) => ({ residentId: row.id, name: row.name, department: row.department, ...score(row, m.weights), lastReview: lastReview.get(row.id) ?? null }))
            .sort((a, b) => b.score - a.score);
        res.json({ residents, model: { trainedOn: m.trainedOn, trainedAt: m.trainedAt } });
    } catch (error) {
        fail(res, error);
    }
});

router.post('/:residentId/review', async (req, res) => {
    try {
        const residentId = Number(req.params.residentId);
        const { decision } = req.body ?? {};
        const note = typeof req.body?.note === 'string' ? req.body.note.trim().slice(0, 1000) || null : null;
        if (!Number.isInteger(residentId)) return res.status(400).json({ message: 'Invalid resident.' });
        if (!DECISIONS.includes(decision)) return res.status(400).json({ message: `decision must be one of ${DECISIONS.join(', ')}.` });

        const m = await model();
        const row = (await pool.query(FEATURE_SQL, [await today()])).rows.find((r) => r.id === residentId);
        if (!row) return res.status(404).json({ message: 'Active resident not found.' });
        const s = score(row, m.weights);

        const { rows } = await pool.query(
            `INSERT INTO risk_reviews (resident_id, reviewed_by, score, level, decision, note)
             VALUES ($1, $2, $3, $4, $5, $6) RETURNING id, created_at`,
            [residentId, req.user.id, s.score, s.level, decision, note]
        );
        await audit(req, { action: 'RISK_REVIEWED', entityType: 'resident', entityId: residentId, details: { score: s.score, level: s.level, decision } });
        res.status(201).json({ review: { id: rows[0].id, decision, note, score: s.score, level: s.level, at: rows[0].created_at } });
    } catch (error) {
        fail(res, error);
    }
});

module.exports = router;
module.exports.train = train;
module.exports.PRIOR = PRIOR;
