// Builds the monthly progress report of one resident (FR-23) as a PDF with PDFKit.
// gatherReportData() reads the database; renderReportPdf() draws the document.
// Medical information is never read here.

const PDFDocument = require('pdfkit');

const SECTION_KEYS = ['admin', 'workshops', 'points', 'incidents'];

const COLORS = { ink: '#16202b', muted: '#5b6673', line: '#dde3e8', accent: '#0e6e6a', soft: '#f4f6f8', danger: '#8f2219' };

const fmtDate = (d) => {
    if (!d) return '—';
    const [y, m, day] = d.split('-').map(Number);
    return new Date(Date.UTC(y, m - 1, day)).toLocaleDateString('en-GB', { day: 'numeric', month: 'short', year: 'numeric', timeZone: 'UTC' });
};
const ageOn = (birth, on) => {
    if (!birth) return null;
    const [by, bm, bd] = birth.split('-').map(Number);
    const [y, m, d] = on.split('-').map(Number);
    return y - by - (m < bm || (m === bm && d < bd) ? 1 : 0);
};
const shorten = (text, max) => (text && text.length > max ? `${text.slice(0, max - 1)}…` : text || '');

async function gatherReportData(pool, residentId, from, to) {
    const resident = (await pool.query(
        `SELECT id, name, file_number, department, workshop, educator, social_worker, status,
                to_char(birth_date, 'YYYY-MM-DD') AS birth_date, to_char(admitted_at, 'YYYY-MM-DD') AS admitted_at,
                COALESCE(points, 0) AS points, level
         FROM residents WHERE id = $1`,
        [residentId]
    )).rows[0];
    if (!resident) return null;
    const range = [residentId, from, to];

    const workshops = (await pool.query(
        `SELECT w.name,
                COUNT(s.id)::int AS sessions,
                COUNT(a.id) FILTER (WHERE a.present)::int AS present,
                COUNT(a.id) FILTER (WHERE a.present AND a.method = 'RFID')::int AS rfid
         FROM workshop_enrollments e
         JOIN workshops w ON w.id = e.workshop_id
         LEFT JOIN workshop_sessions s ON s.workshop_id = w.id AND s.session_date BETWEEN $2 AND $3
         LEFT JOIN attendance a ON a.session_id = s.id AND a.resident_id = e.resident_id
         WHERE e.resident_id = $1
         GROUP BY w.name ORDER BY w.name`,
        range
    )).rows;

    const skills = (await pool.query(
        `SELECT k.name, w.name AS workshop, to_char(v.validated_at, 'YYYY-MM-DD') AS date
         FROM skill_validations v JOIN skills k ON k.id = v.skill_id JOIN workshops w ON w.id = k.workshop_id
         WHERE v.resident_id = $1 AND v.validated AND v.validated_at::date BETWEEN $2 AND $3
         ORDER BY v.validated_at`,
        range
    )).rows;
    const skillsTotal = (await pool.query(
        'SELECT COUNT(*)::int AS n FROM skill_validations WHERE resident_id = $1 AND validated', [residentId]
    )).rows[0].n;

    const transactions = (await pool.query(
        `SELECT to_char(t.created_at, 'YYYY-MM-DD') AS date, t.type, t.amount, t.status, t.reason,
                COALESCE(pr.label, rw.name, initcap(lower(t.type))) AS label
         FROM point_transactions t
         LEFT JOIN point_rules pr ON pr.id = t.rule_id
         LEFT JOIN rewards rw ON rw.id = t.reward_id
         WHERE t.resident_id = $1 AND t.created_at::date BETWEEN $2 AND $3
         ORDER BY t.created_at`,
        range
    )).rows;

    const incidents = (await pool.query(
        `SELECT to_char(created_at, 'YYYY-MM-DD') AS date, title, severity, status
         FROM incidents WHERE resident_id = $1 AND created_at::date BETWEEN $2 AND $3 ORDER BY created_at`,
        range
    )).rows;

    const alerts = (await pool.query(
        `SELECT to_char(raised_at AT TIME ZONE current_setting('TimeZone'), 'YYYY-MM-DD') AS date, type, severity, status
         FROM alerts WHERE resident_id = $1 AND (raised_at AT TIME ZONE current_setting('TimeZone'))::date BETWEEN $2 AND $3
         ORDER BY raised_at`,
        range
    )).rows;

    return { resident, from, to, workshops, skills, skillsTotal, transactions, incidents, alerts };
}

// ---- Drawing helpers -------------------------------------------------------

function heading(doc, text) {
    ensureSpace(doc, 60);
    doc.moveDown(0.8);
    doc.font('Helvetica-Bold').fontSize(13).fillColor(COLORS.accent).text(text);
    const y = doc.y + 3;
    doc.moveTo(doc.page.margins.left, y).lineTo(doc.page.width - doc.page.margins.right, y)
        .lineWidth(0.8).strokeColor(COLORS.accent).stroke();
    doc.moveDown(0.6);
    doc.font('Helvetica').fontSize(10).fillColor(COLORS.ink);
}

function note(doc, text) {
    doc.font('Helvetica-Oblique').fontSize(9.5).fillColor(COLORS.muted).text(text);
    doc.font('Helvetica').fontSize(10).fillColor(COLORS.ink);
}

function ensureSpace(doc, height) {
    if (doc.y + height > doc.page.height - doc.page.margins.bottom) doc.addPage();
}

// Two columns of label: value pairs.
function facts(doc, pairs) {
    const left = doc.page.margins.left;
    const colWidth = (doc.page.width - left - doc.page.margins.right) / 2;
    for (let i = 0; i < pairs.length; i += 2) {
        ensureSpace(doc, 30);
        const y = doc.y;
        let bottom = y;
        pairs.slice(i, i + 2).forEach(([label, value], j) => {
            const x = left + j * colWidth;
            doc.font('Helvetica').fontSize(8.5).fillColor(COLORS.muted).text(label.toUpperCase(), x, y, { width: colWidth - 12 });
            doc.font('Helvetica-Bold').fontSize(10.5).fillColor(COLORS.ink).text(value || '—', x, doc.y + 1, { width: colWidth - 12 });
            bottom = Math.max(bottom, doc.y);
        });
        doc.x = left;
        doc.y = bottom + 8;
    }
    doc.font('Helvetica').fontSize(10).fillColor(COLORS.ink);
}

// Simple table with a header row, wrapping cells and page breaks.
function table(doc, columns, rows) {
    const left = doc.page.margins.left;
    const total = doc.page.width - left - doc.page.margins.right;
    const widths = columns.map((c) => c.width * total);
    const pad = 5;

    const drawRow = (cells, { header = false } = {}) => {
        doc.font(header ? 'Helvetica-Bold' : 'Helvetica').fontSize(header ? 8.5 : 9.5);
        const heights = cells.map((cell, i) => doc.heightOfString(String(cell), { width: widths[i] - pad * 2 }));
        const h = Math.max(...heights) + pad * 2;
        if (doc.y + h > doc.page.height - doc.page.margins.bottom) {
            doc.addPage();
            if (!header) drawRow(columns.map((c) => c.label), { header: true });
        }
        const y = doc.y;
        if (header) doc.rect(left, y, total, h).fill(COLORS.soft);
        let x = left;
        cells.forEach((cell, i) => {
            doc.fillColor(header ? COLORS.muted : (columns[i].color?.(cell) || COLORS.ink))
                .text(String(cell), x + pad, y + pad, { width: widths[i] - pad * 2, align: columns[i].align || 'left' });
            x += widths[i];
        });
        doc.moveTo(left, y + h).lineTo(left + total, y + h).lineWidth(0.5).strokeColor(COLORS.line).stroke();
        doc.x = left;
        doc.y = y + h;
    };

    drawRow(columns.map((c) => c.label), { header: true });
    rows.forEach((r) => drawRow(r));
    doc.moveDown(0.5);
    doc.font('Helvetica').fontSize(10).fillColor(COLORS.ink);
}

// ---- The report ------------------------------------------------------------

function renderReportPdf(data, { reference, sections, observations, generatedBy, generatedAt }) {
    const { resident: r } = data;
    const doc = new PDFDocument({
        size: 'A4',
        margins: { top: 50, bottom: 60, left: 50, right: 50 },
        bufferPages: true,
        info: {
            Title: `Progress report ${r.file_number} ${data.from} to ${data.to}`,
            Author: 'Renova · Juvenile reform center',
            Subject: 'Monthly progress report (no medical information)'
        }
    });
    const chunks = [];
    doc.on('data', (c) => chunks.push(c));
    const done = new Promise((resolve) => doc.on('end', () => resolve(Buffer.concat(chunks))));

    // Title block
    const contentWidth = doc.page.width - doc.page.margins.left - doc.page.margins.right;
    doc.font('Helvetica-Bold').fontSize(10).fillColor(COLORS.accent).text('RENOVA · JUVENILE REFORM CENTER', 50, 50);
    doc.font('Helvetica').fontSize(8.5).fillColor(COLORS.muted)
        .text(`Reference ${reference}`, 50, 51, { width: contentWidth, align: 'right' });
    doc.x = 50;
    doc.y = 76;
    doc.font('Helvetica-Bold').fontSize(20).fillColor(COLORS.ink).text('Monthly progress report');
    doc.font('Helvetica').fontSize(12).fillColor(COLORS.ink)
        .text(`${r.name} · ${r.file_number}`)
        .fillColor(COLORS.muted).text(`Period: ${fmtDate(data.from)} to ${fmtDate(data.to)}`);
    doc.moveDown(0.6);
    const boxY = doc.y;
    doc.rect(doc.page.margins.left, boxY, doc.page.width - 100, 34).fill('#fdf1dc');
    doc.font('Helvetica').fontSize(8.5).fillColor('#7a4700').text(
        'Confidential. For the juvenile judge and the center\'s staff only. This report contains no medical information. ' +
        'Points and levels describe behaviour in the center and never decide release, sentence or legal status.',
        doc.page.margins.left + 8, boxY + 7, { width: doc.page.width - 116 }
    );
    doc.x = doc.page.margins.left;
    doc.y = boxY + 42;
    doc.font('Helvetica').fontSize(10).fillColor(COLORS.ink);

    if (sections.includes('admin')) {
        heading(doc, 'Administrative summary');
        const age = ageOn(r.birth_date, data.to);
        facts(doc, [
            ['Full name', r.name],
            ['File number', r.file_number],
            ['Date of birth', r.birth_date ? `${fmtDate(r.birth_date)}${age !== null ? ` (${age} years)` : ''}` : '—'],
            ['Admitted on', fmtDate(r.admitted_at)],
            ['Department', r.department],
            ['Status', r.status],
            ['Educator', r.educator],
            ['Social worker', r.social_worker]
        ]);
    }

    if (sections.includes('workshops')) {
        heading(doc, 'Workshops and skills');
        if (data.workshops.length === 0) {
            note(doc, 'Not enrolled in any workshop.');
        } else {
            table(doc, [
                { label: 'Workshop', width: 0.4 },
                { label: 'Sessions held', width: 0.18, align: 'right' },
                { label: 'Present', width: 0.14, align: 'right' },
                { label: 'Attendance', width: 0.14, align: 'right' },
                { label: 'By badge', width: 0.14, align: 'right' }
            ], data.workshops.map((w) => [
                w.name, w.sessions, w.present,
                w.sessions ? `${Math.round((w.present / w.sessions) * 100)} %` : '—',
                w.rfid
            ]));
        }
        doc.font('Helvetica-Bold').text(`Skills validated in the period: ${data.skills.length}`, { continued: true })
            .font('Helvetica').fillColor(COLORS.muted).text(`   (${data.skillsTotal} since admission)`);
        doc.fillColor(COLORS.ink);
        if (data.skills.length > 0) {
            doc.moveDown(0.3);
            table(doc, [
                { label: 'Date', width: 0.2 },
                { label: 'Skill', width: 0.5 },
                { label: 'Workshop', width: 0.3 }
            ], data.skills.map((s) => [fmtDate(s.date), s.name, s.workshop]));
        }
    }

    if (sections.includes('points')) {
        heading(doc, 'Points, level and rewards');
        const approved = data.transactions.filter((t) => t.status === 'APPROVED');
        const sum = (type) => approved.filter((t) => t.type === type).reduce((s, t) => s + t.amount, 0);
        const pending = data.transactions.filter((t) => t.status === 'PENDING').length;
        facts(doc, [
            ['Current balance', `${r.points} points`],
            ['Current level', r.level],
            ['Awarded in the period', sum('AWARD') ? `+${sum('AWARD')} points` : '0 points'],
            ['Deducted in the period', sum('DEDUCTION') ? `-${sum('DEDUCTION')} points` : '0 points'],
            ['Spent on rewards', `${sum('REDEMPTION')} points`],
            ['Deductions waiting for approval', String(pending)]
        ]);
        if (approved.length === 0) {
            note(doc, 'No approved points transaction in the period.');
        } else {
            const sign = { AWARD: '+', DEDUCTION: '-', REDEMPTION: '-', ADJUSTMENT: '' };
            table(doc, [
                { label: 'Date', width: 0.16 },
                { label: 'Type', width: 0.16 },
                { label: 'Rule or reward', width: 0.26 },
                { label: 'Reason', width: 0.30 },
                { label: 'Points', width: 0.12, align: 'right', color: (v) => (String(v).startsWith('-') ? COLORS.danger : null) }
            ], approved.map((t) => [
                fmtDate(t.date),
                t.type.charAt(0) + t.type.slice(1).toLowerCase(),
                t.label,
                shorten(t.reason, 90),
                `${sign[t.type] ?? ''}${t.amount}`
            ]));
        }
    }

    if (sections.includes('incidents')) {
        heading(doc, 'Incidents and emergency alerts');
        if (data.incidents.length === 0) {
            note(doc, 'No incident recorded in the period.');
        } else {
            table(doc, [
                { label: 'Date', width: 0.18 },
                { label: 'Incident', width: 0.52 },
                { label: 'Severity', width: 0.15 },
                { label: 'Status', width: 0.15 }
            ], data.incidents.map((i) => [fmtDate(i.date), i.title, i.severity, i.status.replace('_', ' ')]));
        }
        doc.moveDown(0.3);
        if (data.alerts.length === 0) {
            note(doc, 'No emergency alert involving the resident in the period.');
        } else {
            table(doc, [
                { label: 'Date', width: 0.18 },
                { label: 'Emergency alert', width: 0.52 },
                { label: 'Severity', width: 0.15 },
                { label: 'Status', width: 0.15 }
            ], data.alerts.map((a) => [fmtDate(a.date), a.type.replace('_', ' ').toLowerCase().replace(/^./, (c) => c.toUpperCase()), a.severity, a.status]));
        }
    }

    if (observations) {
        heading(doc, 'Observations of the staff');
        doc.font('Helvetica').fontSize(10.5).fillColor(COLORS.ink).text(observations, { lineGap: 2 });
    }

    // Signature block
    ensureSpace(doc, 110);
    doc.moveDown(1.5);
    const sigY = doc.y;
    const half = (doc.page.width - 100) / 2;
    doc.font('Helvetica').fontSize(9).fillColor(COLORS.muted)
        .text('Prepared by', 50, sigY)
        .font('Helvetica-Bold').fontSize(10.5).fillColor(COLORS.ink).text(generatedBy.name, 50)
        .font('Helvetica').fontSize(9).fillColor(COLORS.muted).text(generatedBy.role, 50)
        .text(`on ${generatedAt}`, 50);
    doc.text('Signature and stamp of the center', 50 + half, sigY);
    doc.moveTo(50 + half, sigY + 60).lineTo(doc.page.width - 50, sigY + 60).lineWidth(0.5).strokeColor(COLORS.muted).stroke();

    // Footer on every page
    const range = doc.bufferedPageRange();
    for (let i = range.start; i < range.start + range.count; i += 1) {
        doc.switchToPage(i);
        const bottom = doc.page.margins.bottom;
        doc.page.margins.bottom = 0;
        doc.font('Helvetica').fontSize(8).fillColor(COLORS.muted).text(
            `${reference} · ${r.file_number} · Page ${i + 1} of ${range.count}`,
            50, doc.page.height - 40, { width: doc.page.width - 100, align: 'center', lineBreak: false }
        );
        doc.page.margins.bottom = bottom;
    }

    doc.end();
    return done;
}

module.exports = { SECTION_KEYS, gatherReportData, renderReportPdf };
