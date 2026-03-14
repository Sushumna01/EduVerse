// ============================================================
//  server.js — EduVerse Backend Entry Point
//  Node.js + Express + Firebase Admin SDK
// ============================================================

'use strict';

require('dotenv').config();

const express = require('express');
const cors = require('cors');

// ── Firebase Admin initialisation ────────────────────────────
const admin = require('firebase-admin');

if (!admin.apps.length) {
    // Option A: GOOGLE_APPLICATION_CREDENTIALS env var points to a JSON file
    // Option B: Inline env vars (useful for hosted environments)

    if (process.env.FIREBASE_PROJECT_ID) {
        // Inline credentials
        admin.initializeApp({
            credential: admin.credential.cert({
                projectId: process.env.FIREBASE_PROJECT_ID,
                clientEmail: process.env.FIREBASE_CLIENT_EMAIL,
                // Newlines must be unescaped when passed as env var
                privateKey: (process.env.FIREBASE_PRIVATE_KEY || '').replace(/\\n/g, '\n')
            })
        });
    } else {
        // JSON file via GOOGLE_APPLICATION_CREDENTIALS (default)
        admin.initializeApp({
            credential: admin.credential.applicationDefault()
        });
    }
}

const db = admin.firestore();

// ── Express app ───────────────────────────────────────────────
const app = express();

// Store admin references as app-level locals —
// routes import from here instead of re-initialising
global._admin = admin;
global._db = db;

// ── Middleware ────────────────────────────────────────────────
const allowedOrigins = (process.env.ALLOWED_ORIGINS || '*').split(',').map(s => s.trim());

app.use(cors({
    origin: function (origin, callback) {
        // Allow requests with no origin (e.g., file://, Postman, curl)
        if (!origin || allowedOrigins.includes('*') || allowedOrigins.includes(origin)) {
            callback(null, true);
        } else {
            callback(new Error('Not allowed by CORS: ' + origin));
        }
    },
    methods: ['GET', 'POST', 'PATCH', 'DELETE', 'OPTIONS'],
    allowedHeaders: ['Content-Type', 'Authorization'],
    credentials: true
}));

app.use(express.json());
app.use(express.urlencoded({ extended: true }));

// ── Request logger (simple) ───────────────────────────────────
app.use(function (req, _res, next) {
    console.log(`[${new Date().toISOString()}] ${req.method} ${req.path}`);
    next();
});

// ── Routes ────────────────────────────────────────────────────
app.use('/api/auth', require('./routes/auth'));
app.use('/api/users', require('./routes/users'));
app.use('/api/classrooms', require('./routes/classrooms'));
app.use('/api/enrollments', require('./routes/enrollments'));
app.use('/api/attendance', require('./routes/attendance'));
app.use('/api/syllabus', require('./routes/syllabus'));
app.use('/api/exams', require('./routes/exams'));
app.use('/api/messages', require('./routes/messages'));

// ── Health check ──────────────────────────────────────────────
app.get('/api/health', (_req, res) => {
    res.json({ status: 'ok', timestamp: new Date().toISOString(), service: 'EduVerse API' });
});

// ── 404 handler ───────────────────────────────────────────────
app.use((_req, res) => {
    res.status(404).json({ error: 'Route not found' });
});

// ── Global error handler ─────────────────────────────────────
// eslint-disable-next-line no-unused-vars
app.use(function (err, _req, res, _next) {
    console.error('[EduVerse Error]', err.message);
    const status = err.status || 500;
    res.status(status).json({ error: err.message || 'Internal server error' });
});

// ── Start ─────────────────────────────────────────────────────
const PORT = process.env.PORT || 5000;
app.listen(PORT, () => {
    console.log(`\n🚀 EduVerse API running on http://localhost:${PORT}`);
    console.log(`   Health: http://localhost:${PORT}/api/health\n`);
});

module.exports = app;
