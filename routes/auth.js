// ============================================================
//  routes/auth.js — Authentication Endpoints
// ============================================================
//  POST /api/auth/register  — Create Firebase Auth user + Firestore profile
//  POST /api/auth/login     — Verify credentials, return user profile
//  GET  /api/auth/me        — Return current user's Firestore profile
// ============================================================

'use strict';

const express = require('express');
const { body, validationResult } = require('express-validator');
const admin = global._admin || require('firebase-admin');
const db = global._db || admin.firestore();
const { verifyToken } = require('../middleware/auth');

const router = express.Router();

// ── Helpers ───────────────────────────────────────────────────
function handleValidation(req, res) {
    const errors = validationResult(req);
    if (!errors.isEmpty()) {
        res.status(400).json({ errors: errors.array() });
        return true; // caller should return
    }
    return false;
}

// ════════════════════════════════════════════════════════════
//  POST /api/auth/register
//  Body: { name, email, password, role, course?, yearOfStudy?, subject? }
// ════════════════════════════════════════════════════════════
router.post(
    '/register',
    [
        body('name').trim().notEmpty().withMessage('Name is required'),
        body('email').isEmail().normalizeEmail().withMessage('Valid email required'),
        body('password').isLength({ min: 6 }).withMessage('Password must be at least 6 characters'),
        body('role').isIn(['student', 'teacher']).withMessage('Role must be "student" or "teacher"')
    ],
    async (req, res) => {
        if (handleValidation(req, res)) return;

        const { name, email, password, role, course, yearOfStudy, subject } = req.body;

        try {
            // 1. Create Firebase Auth user
            const userRecord = await admin.auth().createUser({
                email,
                password,
                displayName: name
            });
            const uid = userRecord.uid;

            // 2. Build Firestore user document
            const userData = {
                uid,
                name,
                email,
                role,
                createdAt: admin.firestore.FieldValue.serverTimestamp(),
                lastLoginAt: admin.firestore.FieldValue.serverTimestamp()
            };

            if (role === 'student') {
                userData.course = course || 'General';
                userData.yearOfStudy = yearOfStudy || 'Year 1';
                userData.attendanceCount = 0;
                userData.totalClasses = 0;
            } else if (role === 'teacher') {
                userData.subject = subject || 'General';
            }

            // 3. Write to Firestore
            await db.collection('users').doc(uid).set(userData);

            return res.status(201).json({
                message: 'Registration successful',
                uid,
                name,
                email,
                role
            });

        } catch (err) {
            if (err.code === 'auth/email-already-exists') {
                return res.status(409).json({ error: 'Email is already registered.' });
            }
            console.error('[register]', err.message);
            return res.status(500).json({ error: err.message });
        }
    }
);

// ════════════════════════════════════════════════════════════
//  POST /api/auth/login
//  Note: Firebase Auth sign-in must happen client-side (Firebase REST API
//  or the client SDK). This endpoint accepts an already-signed-in user's
//  ID token and returns their full Firestore profile + updates lastLoginAt.
//
//  Body: { idToken }
// ════════════════════════════════════════════════════════════
router.post(
    '/login',
    [body('idToken').notEmpty().withMessage('idToken is required')],
    async (req, res) => {
        if (handleValidation(req, res)) return;

        const { idToken } = req.body;

        try {
            // Verify the ID token
            const decoded = await admin.auth().verifyIdToken(idToken);
            const uid = decoded.uid;

            // Fetch Firestore profile
            const snap = await db.collection('users').doc(uid).get();

            let userData;
            if (!snap.exists) {
                // Graceful recovery: create minimal profile from Auth data
                userData = {
                    uid,
                    name: decoded.name || decoded.email.split('@')[0],
                    email: decoded.email || '',
                    role: 'student',
                    attendanceCount: 0,
                    totalClasses: 0,
                    createdAt: admin.firestore.FieldValue.serverTimestamp(),
                    lastLoginAt: admin.firestore.FieldValue.serverTimestamp(),
                    recovered: true
                };
                await db.collection('users').doc(uid).set(userData);
            } else {
                userData = snap.data();
                // Update lastLoginAt (non-blocking)
                db.collection('users').doc(uid).update({
                    lastLoginAt: admin.firestore.FieldValue.serverTimestamp()
                }).catch(() => { });
            }

            return res.status(200).json({ message: 'Login verified', user: { ...userData, uid } });

        } catch (err) {
            console.error('[login]', err.message);
            return res.status(401).json({ error: 'Invalid token: ' + err.message });
        }
    }
);

// ════════════════════════════════════════════════════════════
//  GET /api/auth/me  (requires Bearer token)
// ════════════════════════════════════════════════════════════
router.get('/me', verifyToken, async (req, res) => {
    try {
        const snap = await db.collection('users').doc(req.user.uid).get();
        if (!snap.exists) {
            return res.status(404).json({ error: 'User profile not found.' });
        }
        return res.json({ user: { ...snap.data(), uid: req.user.uid } });
    } catch (err) {
        console.error('[me]', err.message);
        return res.status(500).json({ error: err.message });
    }
});

module.exports = router;
