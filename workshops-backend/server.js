
require('dotenv').config();

const express = require('express');
const cors = require('cors');
const cookieParser = require('cookie-parser');
const pool = require('./db');
const workshopRoutes = require('./routes/workshops');
const rfidRoutes = require('./routes/rfid');
const residentRoutes = require('./routes/residents');
const authRoutes = require('./routes/auth');
const dashboardRoutes = require('./routes/dashboard');
const medicalRoutes = require('./routes/medical');
const workshopActivityRoutes = require('./routes/workshopActivity');
const pointsRoutes = require('./routes/points');
const alertRoutes = require('./routes/alerts');
const familyRoutes = require('./routes/family');
const auditLogRoutes = require('./routes/auditLogs');
const reportRoutes = require('./routes/reports');
const staffRoutes = require('./routes/staff');
const incidentRoutes = require('./routes/incidents');
const educationRoutes = require('./routes/education');
const socialRoutes = require('./routes/social');
const riskRoutes = require('./routes/risk');
const { requireAuth } = require('./middleware/auth');

const app = express();

// Behind a reverse proxy (nginx in Docker), use the client address it forwards, so the audit log
// and the per-IP rate limit see real clients instead of the proxy. Set TRUST_PROXY=1 only there.
if (process.env.TRUST_PROXY) {
    app.set('trust proxy', Number(process.env.TRUST_PROXY) || process.env.TRUST_PROXY);
}

// Middleware
app.use(cors());
app.use(express.json());
app.use(cookieParser());

// Welcome route
app.get('/', (req, res) => {
    res.json({
        message: 'Juvenile Reform Center - Workshops API',
        status: 'Running'
    });
});

// Health check
app.get('/api/health', (req, res) => {
    res.json({
        success: true,
        message: 'Workshops backend is working!'
    });
});

// PostgreSQL connection test
app.get('/api/db-test', async (req, res) => {
    try {
        const result = await pool.query('SELECT NOW()');

        res.json({
            message: 'PostgreSQL connection successful!',
            time: result.rows[0].now
        });
    } catch (error) {
        console.error('Database error:', error);

        res.status(500).json({
            message: 'Database connection failed'
        });
    }
});

// Sign-in (JWT + authenticator app) and the supervisor dashboard
app.use('/api/auth', authRoutes);
app.use('/api/dashboard', dashboardRoutes);
app.use('/api/medical', medicalRoutes);

// Workshops routes (sessions, attendance and skills first, then the workshops CRUD)
app.use('/api/workshops', workshopActivityRoutes);
app.use('/api/workshops', workshopRoutes);
// Residents routes
app.use('/api/residents', residentRoutes);

// RFID routes
app.use('/api/rfid', rfidRoutes);

// Emergency alerts: web, live stream, escalation and IoT devices
app.use('/api/alerts', alertRoutes);

// Family portal: access requests, verification, guardian summary and notifications
app.use('/api/family', familyRoutes);

// Audit log (read-only, append-only table with a hash chain)
app.use('/api/audit-logs', auditLogRoutes);

// Monthly progress reports in PDF (no medical information)
app.use('/api/reports', reportRoutes);

// Departments and staff accounts (administrator and supervisor)
app.use('/api/departments', staffRoutes.departments);
app.use('/api/staff', staffRoutes.staff);

// Incident reports with a review step, separate from points
app.use('/api/incidents', incidentRoutes);

// Education: classes, attendance, grades and literacy level
app.use('/api/education', educationRoutes);

// Social follow-up: cases, rehabilitation plan and confidential notes
app.use('/api/social', socialRoutes);

// AI early warning: risk score per resident, reviewed by a person
app.use('/api/risk', riskRoutes);

// Points and rewards (rules, awards, deductions with approval, levels, catalogue).
// Mounted last: any /api path not matched above needs a signed-in user.
app.use('/api', requireAuth, pointsRoutes);

// Start server
// 5001, not 5000: macOS uses port 5000 for AirPlay Receiver. vite.config.js proxies /api here.
const PORT = process.env.PORT || 5001;

app.listen(PORT, () => {
    console.log(`Workshops backend running on port ${PORT}`);
});
