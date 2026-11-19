
require('dotenv').config();

const express = require('express');
const cors = require('cors');
const pool = require('./db');
const workshopRoutes = require('./routes/workshops');
const rfidRoutes = require('./routes/rfid');
const residentRoutes = require('./routes/residents');

const app = express();

// Middleware
app.use(cors());
app.use(express.json());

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

// Workshops routes
app.use('/api/workshops', workshopRoutes);
// Residents routes
app.use('/api/residents', residentRoutes);

// RFID routes
app.use('/api/rfid', rfidRoutes);

// Start server
const PORT = process.env.PORT || 5000;

app.listen(PORT, () => {
    console.log(`Workshops backend running on port ${PORT}`);
});
