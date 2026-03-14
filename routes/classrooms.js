// ============================================================
//  routes/classrooms.js — Classroom Endpoints
// ============================================================
//  POST   /api/classrooms              — Teacher creates classroom
//  GET    /api/classrooms              — Teacher lists own classrooms
//  GET    /api/classrooms/code/:code   — Student looks up classroom by join code
//  GET    /api/classrooms/:id          — Get single classroom
//  PATCH  /api/classrooms/:id          — Teacher updates classroom
//  DELETE /api/classrooms/:id          — Teacher deletes classroom
// ============================================================

'use strict';

const express = require('express');
const { body, query, validationResult } = require('express-validator');
const admin = global._admin || require('firebase-admin');
const db = global._db || admin.firestore();
const { verifyToken } = require('../middleware/auth');
const { requireRole } = require('../middleware/role');

const router = express.Router();

// ── Utility: generate a 6-char alphanumeric join code ─────────
function generateCode(len = 6) {
    const chars = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';
    let code = '';
    for (let i = 0; i < len; i++) {
        code += chars.charAt(Math.floor(Math.random() * chars.length));
    }
    return code;
}

// ════════════════════════════════════════════════════════════
//  POST /api/classrooms  (teacher only)
//  Body: { subject, topic, schedule? }
// ════════════════════════════════════════════════════════════
router.post(
    '/',
    verifyToken,
    requireRole('teacher'),
    [
        body('subject').trim().notEmpty().withMessage('Subject is required'),
        body('topic').trim().notEmpty().withMessage('Topic is required'),
        body('schedule').optional().trim()
    ],
    async (req, res) => {
        const errors = validationResult(req);
        if (!errors.isEmpty()) return res.status(400).json({ errors: errors.array() });

        const { subject, topic, schedule } = req.body;
        const uid = req.user.uid;
        const teacherName = req.userProfile?.name || '';

        // Ensure unique join code
        let joinCode;
        let attempts = 0;
        while (attempts < 5) {
            const candidate = generateCode(6);
            const existing = await db.collection('classrooms')
                .where('joinCode', '==', candidate)
                .limit(1)
                .get();
            if (existing.empty) { joinCode = candidate; break; }
            attempts++;
        }

        if (!joinCode) {
            return res.status(500).json({ error: 'Could not generate a unique join code. Try again.' });
        }

        try {
            const docRef = await db.collection('classrooms').add({
                subject,
                topic,
                schedule: schedule || null,
                teacherId: uid,
                teacherName,
                joinCode,
                active: false,
                createdAt: admin.firestore.FieldValue.serverTimestamp()
            });

            return res.status(201).json({
                message: 'Classroom created',
                classroomId: docRef.id,
                joinCode
            });
        } catch (err) {
            console.error('[classrooms POST]', err.message);
            return res.status(500).json({ error: err.message });
        }
    }
);

// ════════════════════════════════════════════════════════════
//  GET /api/classrooms  — Teacher's own classrooms (or all if admin)
//  Query: ?teacherId=<uid>  (optional, defaults to current user)
// ════════════════════════════════════════════════════════════
router.get('/', verifyToken, async (req, res) => {
    const teacherId = req.query.teacherId || req.user.uid;

    try {
        const snap = await db.collection('classrooms')
            .where('teacherId', '==', teacherId)
            .orderBy('createdAt', 'desc')
            .get();

        const classrooms = snap.docs.map(doc => ({ id: doc.id, ...doc.data() }));
        return res.json({ classrooms });
    } catch (err) {
        console.error('[classrooms GET list]', err.message);
        return res.status(500).json({ error: err.message });
    }
});

// ════════════════════════════════════════════════════════════
//  GET /api/classrooms/code/:joinCode  — Lookup by join code (student use)
//  NOTE: This route must be declared BEFORE /api/classrooms/:id
//        so Express doesn't treat "code" as an :id parameter.
// ════════════════════════════════════════════════════════════
router.get('/code/:joinCode', verifyToken, async (req, res) => {
    const code = (req.params.joinCode || '').toUpperCase().trim();

    if (code.length !== 6) {
        return res.status(400).json({ error: 'Join code must be exactly 6 characters.' });
    }

    try {
        const snap = await db.collection('classrooms')
            .where('joinCode', '==', code)
            .limit(1)
            .get();

        if (snap.empty) {
            return res.status(404).json({ error: `No classroom found with code "${code}".` });
        }

        const doc = snap.docs[0];
        return res.json({ classroom: { id: doc.id, ...doc.data() } });
    } catch (err) {
        console.error('[classrooms code lookup]', err.message);
        return res.status(500).json({ error: err.message });
    }
});

// ════════════════════════════════════════════════════════════
//  GET /api/classrooms/:id
// ════════════════════════════════════════════════════════════
router.get('/:id', verifyToken, async (req, res) => {
    try {
        const snap = await db.collection('classrooms').doc(req.params.id).get();
        if (!snap.exists) return res.status(404).json({ error: 'Classroom not found.' });
        return res.json({ classroom: { id: snap.id, ...snap.data() } });
    } catch (err) {
        console.error('[classrooms GET one]', err.message);
        return res.status(500).json({ error: err.message });
    }
});

// ════════════════════════════════════════════════════════════
//  PATCH /api/classrooms/:id  (owner teacher only)
//  Updatable: subject, topic, schedule, active
// ════════════════════════════════════════════════════════════
router.patch(
    '/:id',
    verifyToken,
    requireRole('teacher'),
    async (req, res) => {
        const { id } = req.params;

        try {
            const snap = await db.collection('classrooms').doc(id).get();
            if (!snap.exists) return res.status(404).json({ error: 'Classroom not found.' });
            if (snap.data().teacherId !== req.user.uid) {
                return res.status(403).json({ error: 'Forbidden: you are not the owner of this classroom.' });
            }

            const allowed = ['subject', 'topic', 'schedule', 'active'];
            const updates = {};
            allowed.forEach(f => { if (req.body[f] !== undefined) updates[f] = req.body[f]; });
            updates.updatedAt = admin.firestore.FieldValue.serverTimestamp();

            await db.collection('classrooms').doc(id).update(updates);
            return res.json({ message: 'Classroom updated.', updated: updates });
        } catch (err) {
            console.error('[classrooms PATCH]', err.message);
            return res.status(500).json({ error: err.message });
        }
    }
);

// ════════════════════════════════════════════════════════════
//  DELETE /api/classrooms/:id  (owner teacher only)
// ════════════════════════════════════════════════════════════
router.delete('/:id', verifyToken, requireRole('teacher'), async (req, res) => {
    const { id } = req.params;

    try {
        const snap = await db.collection('classrooms').doc(id).get();
        if (!snap.exists) return res.status(404).json({ error: 'Classroom not found.' });
        if (snap.data().teacherId !== req.user.uid) {
            return res.status(403).json({ error: 'Forbidden: you are not the owner of this classroom.' });
        }

        await db.collection('classrooms').doc(id).delete();
        return res.json({ message: 'Classroom deleted.' });
    } catch (err) {
        console.error('[classrooms DELETE]', err.message);
        return res.status(500).json({ error: err.message });
    }
});

module.exports = router;
