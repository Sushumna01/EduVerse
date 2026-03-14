// ============================================================
//  routes/exams.js — Exam Schedule Endpoints
// ============================================================
//  POST   /api/exams              — Teacher schedules an exam
//  GET    /api/exams?teacherId=   — List exams ordered by date ASC
//  DELETE /api/exams/:id          — Teacher removes an exam
// ============================================================

'use strict';

const express = require('express');
const { body, validationResult } = require('express-validator');
const admin = global._admin || require('firebase-admin');
const db = global._db || admin.firestore();
const { verifyToken } = require('../middleware/auth');
const { requireRole } = require('../middleware/role');

const router = express.Router();

// ════════════════════════════════════════════════════════════
//  POST /api/exams  (teacher only)
//  Body: { subject, date (YYYY-MM-DD), syllabus? }
// ════════════════════════════════════════════════════════════
router.post(
    '/',
    verifyToken,
    requireRole('teacher'),
    [
        body('subject').trim().notEmpty().withMessage('Exam subject is required'),
        body('date').matches(/^\d{4}-\d{2}-\d{2}$/).withMessage('Date must be YYYY-MM-DD format')
    ],
    async (req, res) => {
        const errors = validationResult(req);
        if (!errors.isEmpty()) return res.status(400).json({ errors: errors.array() });

        const uid = req.user.uid;
        const { subject, date, syllabus } = req.body;

        try {
            const docRef = await db.collection('exams').add({
                teacherId: uid,
                subject,
                date,
                syllabus: syllabus || '',
                createdAt: admin.firestore.FieldValue.serverTimestamp()
            });

            return res.status(201).json({
                message: 'Exam scheduled.',
                id: docRef.id,
                subject,
                date
            });
        } catch (err) {
            console.error('[exams POST]', err.message);
            return res.status(500).json({ error: err.message });
        }
    }
);

// ════════════════════════════════════════════════════════════
//  GET /api/exams?teacherId=<uid>
//  Returns exams ordered by date ASC
// ════════════════════════════════════════════════════════════
router.get('/', verifyToken, async (req, res) => {
    const teacherId = req.query.teacherId || req.user.uid;

    try {
        const snap = await db.collection('exams')
            .where('teacherId', '==', teacherId)
            .orderBy('date', 'asc')
            .get();

        const exams = snap.docs.map(doc => ({ id: doc.id, ...doc.data() }));
        return res.json({ exams });
    } catch (err) {
        console.error('[exams GET]', err.message);
        return res.status(500).json({ error: err.message });
    }
});

// ════════════════════════════════════════════════════════════
//  DELETE /api/exams/:id  (owner teacher only)
// ════════════════════════════════════════════════════════════
router.delete('/:id', verifyToken, requireRole('teacher'), async (req, res) => {
    const { id } = req.params;

    try {
        const snap = await db.collection('exams').doc(id).get();
        if (!snap.exists) return res.status(404).json({ error: 'Exam not found.' });
        if (snap.data().teacherId !== req.user.uid) {
            return res.status(403).json({ error: 'Forbidden: you do not own this exam.' });
        }

        await db.collection('exams').doc(id).delete();
        return res.json({ message: 'Exam deleted.' });
    } catch (err) {
        console.error('[exams DELETE]', err.message);
        return res.status(500).json({ error: err.message });
    }
});

module.exports = router;
