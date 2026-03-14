// ============================================================
//  routes/syllabus.js — Syllabus Topic Endpoints
// ============================================================
//  POST   /api/syllabus              — Teacher adds a topic
//  GET    /api/syllabus?teacherId=   — List topics (ordered by `order` field)
//  PATCH  /api/syllabus/:id          — Toggle done, update text
//  DELETE /api/syllabus/:id          — Remove topic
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
//  POST /api/syllabus  (teacher only)
//  Body: { topic, classroomId? }
// ════════════════════════════════════════════════════════════
router.post(
    '/',
    verifyToken,
    requireRole('teacher'),
    [body('topic').trim().notEmpty().withMessage('Topic text is required')],
    async (req, res) => {
        const errors = validationResult(req);
        if (!errors.isEmpty()) return res.status(400).json({ errors: errors.array() });

        const uid = req.user.uid;
        const { topic, classroomId } = req.body;

        try {
            // Determine current order number (place new topic at end)
            const countSnap = await db.collection('syllabus')
                .where('teacherId', '==', uid)
                .get();
            const order = countSnap.size;

            const docRef = await db.collection('syllabus').add({
                teacherId: uid,
                classroomId: classroomId || null,
                topic,
                done: false,
                order,
                createdAt: admin.firestore.FieldValue.serverTimestamp()
            });

            return res.status(201).json({ message: 'Topic added.', id: docRef.id, topic, order });
        } catch (err) {
            console.error('[syllabus POST]', err.message);
            return res.status(500).json({ error: err.message });
        }
    }
);

// ════════════════════════════════════════════════════════════
//  GET /api/syllabus?teacherId=<uid>
// ════════════════════════════════════════════════════════════
router.get('/', verifyToken, async (req, res) => {
    const teacherId = req.query.teacherId || req.user.uid;

    try {
        const snap = await db.collection('syllabus')
            .where('teacherId', '==', teacherId)
            .orderBy('order', 'asc')
            .get();

        const topics = snap.docs.map(doc => ({ id: doc.id, ...doc.data() }));
        return res.json({ topics });
    } catch (err) {
        console.error('[syllabus GET]', err.message);
        return res.status(500).json({ error: err.message });
    }
});

// ════════════════════════════════════════════════════════════
//  PATCH /api/syllabus/:id  (owner teacher only)
//  Body (one or both): { done: boolean, topic: string }
// ════════════════════════════════════════════════════════════
router.patch('/:id', verifyToken, requireRole('teacher'), async (req, res) => {
    const { id } = req.params;

    try {
        const snap = await db.collection('syllabus').doc(id).get();
        if (!snap.exists) return res.status(404).json({ error: 'Topic not found.' });
        if (snap.data().teacherId !== req.user.uid) {
            return res.status(403).json({ error: 'Forbidden: you do not own this syllabus.' });
        }

        const updates = {};
        if (req.body.done !== undefined) updates.done = Boolean(req.body.done);
        if (req.body.topic !== undefined) updates.topic = String(req.body.topic).trim();
        updates.updatedAt = admin.firestore.FieldValue.serverTimestamp();

        if (Object.keys(updates).length === 1) { // only updatedAt = nothing useful
            return res.status(400).json({ error: 'Provide done or topic to update.' });
        }

        await db.collection('syllabus').doc(id).update(updates);
        return res.json({ message: 'Topic updated.', updated: updates });
    } catch (err) {
        console.error('[syllabus PATCH]', err.message);
        return res.status(500).json({ error: err.message });
    }
});

// ════════════════════════════════════════════════════════════
//  DELETE /api/syllabus/:id  (owner teacher only)
// ════════════════════════════════════════════════════════════
router.delete('/:id', verifyToken, requireRole('teacher'), async (req, res) => {
    const { id } = req.params;

    try {
        const snap = await db.collection('syllabus').doc(id).get();
        if (!snap.exists) return res.status(404).json({ error: 'Topic not found.' });
        if (snap.data().teacherId !== req.user.uid) {
            return res.status(403).json({ error: 'Forbidden: you do not own this topic.' });
        }

        await db.collection('syllabus').doc(id).delete();
        return res.json({ message: 'Topic deleted.' });
    } catch (err) {
        console.error('[syllabus DELETE]', err.message);
        return res.status(500).json({ error: err.message });
    }
});

module.exports = router;
