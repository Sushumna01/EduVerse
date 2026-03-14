// ============================================================
//  routes/users.js — User Profile Endpoints
// ============================================================
//  GET   /api/users/:uid   — Get user profile (own, or teacher reading any)
//  PATCH /api/users/:uid   — Update own profile fields
// ============================================================

'use strict';

const express = require('express');
const { body, validationResult } = require('express-validator');
const admin = global._admin || require('firebase-admin');
const db = global._db || admin.firestore();
const { verifyToken } = require('../middleware/auth');

const router = express.Router();

// ════════════════════════════════════════════════════════════
//  GET /api/users/:uid
// ════════════════════════════════════════════════════════════
router.get('/:uid', verifyToken, async (req, res) => {
    const { uid } = req.params;

    // Only own user or a teacher may read a profile
    // (Teachers need to read student profiles for the attendance table)
    try {
        const snap = await db.collection('users').doc(uid).get();
        if (!snap.exists) {
            return res.status(404).json({ error: 'User not found.' });
        }

        const data = snap.data();

        // Students can only read their own profile
        if (req.user.uid !== uid) {
            // Make sure the requester profile exists and is a teacher
            const requesterSnap = await db.collection('users').doc(req.user.uid).get();
            if (!requesterSnap.exists || requesterSnap.data().role !== 'teacher') {
                return res.status(403).json({ error: 'Forbidden: you can only view your own profile.' });
            }
        }

        return res.json({ user: { ...data, uid } });
    } catch (err) {
        console.error('[users GET]', err.message);
        return res.status(500).json({ error: err.message });
    }
});

// ════════════════════════════════════════════════════════════
//  PATCH /api/users/:uid  — Update profile (own user only)
//  Allowed fields: name, course, yearOfStudy, subject
// ════════════════════════════════════════════════════════════
router.patch(
    '/:uid',
    verifyToken,
    [
        body('name').optional().trim().notEmpty(),
        body('course').optional().trim(),
        body('yearOfStudy').optional().trim(),
        body('subject').optional().trim()
    ],
    async (req, res) => {
        const { uid } = req.params;

        // Only own user may update their profile
        if (req.user.uid !== uid) {
            return res.status(403).json({ error: 'Forbidden: you can only update your own profile.' });
        }

        const errors = validationResult(req);
        if (!errors.isEmpty()) {
            return res.status(400).json({ errors: errors.array() });
        }

        // Whitelist updatable fields
        const allowed = ['name', 'course', 'yearOfStudy', 'subject'];
        const updates = {};
        allowed.forEach(field => {
            if (req.body[field] !== undefined) updates[field] = req.body[field];
        });

        if (Object.keys(updates).length === 0) {
            return res.status(400).json({ error: 'No valid fields provided to update.' });
        }

        updates.updatedAt = admin.firestore.FieldValue.serverTimestamp();

        try {
            await db.collection('users').doc(uid).update(updates);

            // Also update Firebase Auth displayName if name changed
            if (updates.name) {
                admin.auth().updateUser(uid, { displayName: updates.name }).catch(() => { });
            }

            return res.json({ message: 'Profile updated.', updated: updates });
        } catch (err) {
            console.error('[users PATCH]', err.message);
            return res.status(500).json({ error: err.message });
        }
    }
);

module.exports = router;
