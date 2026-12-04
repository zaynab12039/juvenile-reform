// Monthly progress report per resident, in PDF, for the juvenile judge (FR-23, US-20).
// Admin, supervisor and social worker. Medical information is never included.
//
//   POST /api/reports/resident/:id   { from, to, sections: [...], observations? }  generates and stores the PDF
//   GET  /api/reports                 the last 50 generated reports
//   GET  /api/reports/:id/pdf         downloads a stored report (logged)

const crypto = require('crypto');
const express = require('express');
const pool = require('../db');
const audit = require('../audit');
const { requireAuth, requireRole } = require('../middleware/auth');
const { SECTION_KEYS, gatherReportData, renderReportPdf } = require('../reports/residentReport');

const router = express.Router();
router.use(requireAuth, requireRole('ADMIN', 'SUPERVISOR', 'SOCIAL_WORKER'));

const ROLE_LABELS = {
    ADMIN: 'System administrator', SUPERVISOR: 'Supervisor', SOCIAL_WORKER: 'Social worker'
};
const isDate = (v) => typeof v === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(v) && !Number.isNaN(Date.parse(v));

const LIST_SELECT = `
    SELECT rr.id, rr.reference, to_char(rr.period_from, 'YYYY-MM-DD') AS "from", to_char(rr.period_to, 'YYYY-MM-DD') AS "to",
           rr.sections, rr.generated_at AS "generatedAt", rr.sha256, octet_length(rr.pdf) AS size,
           r.id AS "residentId", r.name AS "residentName", r.file_number AS "fileNumber", u.name AS "generatedBy"
    FROM resident_reports rr
    JOIN residents r ON r.id = rr.resident_id
    LEFT JOIN users u ON u.id = rr.generated_by`;

router.get('/', async (req, res) => {
    try {
        const result = await pool.query(`${LIST_SELECT} ORDER BY rr.generated_at DESC LIMIT 50`);
        return res.json({ reports: result.rows });
    } catch (error) {
        console.error('Reports list error:', error);
        return res.status(500).json({ message: 'Could not load the reports.' });
    }
});

router.post('/resident/:id', async (req, res) => {
    const residentId = Number(req.params.id);
    const { from, to } = req.body || {};
    const sections = Array.isArray(req.body?.sections) ? req.body.sections.filter((s) => SECTION_KEYS.includes(s)) : [];
    const observations = typeof req.body?.observations === 'string' ? req.body.observations.trim() : '';

    if (!Number.isInteger(residentId) || residentId <= 0) return res.status(400).json({ message: 'Invalid resident.' });
    if (!isDate(from) || !isDate(to)) return res.status(400).json({ message: 'Choose the start and end dates.' });
    if (from > to) return res.status(400).json({ message: 'The start date must be before the end date.' });
    if ((Date.parse(to) - Date.parse(from)) / 86400000 > 366) return res.status(400).json({ message: 'The period cannot be longer than one year.' });
    if (sections.length === 0 && !observations) return res.status(400).json({ message: 'Choose at least one section.' });
    if (observations.length > 4000) return res.status(400).json({ message: 'Observations are too long (4,000 characters at most).' });

    try {
        const data = await gatherReportData(pool, residentId, from, to);
        if (!data) return res.status(404).json({ message: 'Resident not found.' });

        const id = Number((await pool.query("SELECT nextval('resident_reports_id_seq') AS id")).rows[0].id);
        const reference = `RPT-${from.slice(0, 4)}-${String(id).padStart(5, '0')}`;
        const generatedAt = new Date().toLocaleString('en-GB', { day: 'numeric', month: 'long', year: 'numeric', hour: '2-digit', minute: '2-digit' });
        const pdf = await renderReportPdf(data, {
            reference,
            sections,
            observations,
            generatedBy: { name: req.user.name, role: ROLE_LABELS[req.user.role] || req.user.role },
            generatedAt
        });
        const sha256 = crypto.createHash('sha256').update(pdf).digest('hex');
        await pool.query(
            `INSERT INTO resident_reports (id, reference, resident_id, period_from, period_to, sections, generated_by, pdf, sha256)
             VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9)`,
            [id, reference, residentId, from, to, sections, req.user.id, pdf, sha256]
        );
        await audit(req, { action: 'REPORT_GENERATED', entityType: 'resident', entityId: residentId, details: { reference, from, to, sections: sections.join(',') } });
        const report = (await pool.query(`${LIST_SELECT} WHERE rr.id = $1`, [id])).rows[0];
        return res.status(201).json({ report });
    } catch (error) {
        console.error('Report generation error:', error);
        return res.status(500).json({ message: 'Could not generate the report.' });
    }
});

router.get('/:id/pdf', async (req, res) => {
    const id = Number(req.params.id);
    if (!Number.isInteger(id) || id <= 0) return res.status(400).json({ message: 'Invalid report.' });
    try {
        const row = (await pool.query('SELECT reference, resident_id, pdf, sha256 FROM resident_reports WHERE id = $1', [id])).rows[0];
        if (!row) return res.status(404).json({ message: 'Report not found.' });
        await audit(req, { action: 'REPORT_DOWNLOADED', entityType: 'resident', entityId: row.resident_id, details: { reference: row.reference } });
        res.set({
            'Content-Type': 'application/pdf',
            'Content-Disposition': `attachment; filename="${row.reference}.pdf"`,
            'X-Report-Sha256': row.sha256,
            'Cache-Control': 'no-store'
        });
        return res.send(row.pdf);
    } catch (error) {
        console.error('Report download error:', error);
        return res.status(500).json({ message: 'Could not download the report.' });
    }
});

module.exports = router;
