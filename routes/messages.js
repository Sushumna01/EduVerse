// ============================================================
//  routes/messages.js — Chat Message Endpoints
// ============================================================
//  POST /api/messages              — Send a message to a classroom
//  GET  /api/messages?classroomId= — Paginated messages, newest last
//                     &limit=      — default 30, max 100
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
//  POST /api/messages  (any authenticated user)
//  Body: { classroomId, message }
// ════════════════════════════════════════════════════════════
router.post(
    '/',
    verifyToken,
    [
        body('classroomId').trim().notEmpty().withMessage('classroomId is required'),
        body('message').trim().notEmpty().withMessage('message cannot be empty')
            .isLength({ max: 2000 }).withMessage('Message too long (max 2000 chars)')
    ],
    async (req, res) => {
        const errors = validationResult(req);
        if (!errors.isEmpty()) return res.status(400).json({ errors: errors.array() });

        const uid = req.user.uid;
        const { classroomId, message } = req.body;

        // Get sender's profile for name + role
        let senderName = req.user.name || req.user.email || 'User';
        let senderRole = 'student';

        try {
            const userSnap = await db.collection('users').doc(uid).get();
            if (userSnap.exists) {
                senderName = userSnap.data().name || senderName;
                senderRole = userSnap.data().role || senderRole;
            }
        } catch (_) { /* non-critical */ }

        try {
            const docRef = await db.collection('messages').add({
                classroomId,
                senderId: uid,
                senderName,
                role: senderRole,
                message,
                timestamp: admin.firestore.FieldValue.serverTimestamp()
            });

            return res.status(201).json({
                message: 'Message sent.',
                messageId: docRef.id
            });
        } catch (err) {
            console.error('[messages POST]', err.message);
            return res.status(500).json({ error: err.message });
        }
    }
);

// ════════════════════════════════════════════════════════════
//  GET /api/messages?classroomId=<id>&limit=30
//  Returns messages ordered by timestamp ASC (oldest first)
// ════════════════════════════════════════════════════════════
router.get('/', verifyToken, async (req, res) => {
    const { classroomId } = req.query;
    const limit = Math.min(parseInt(req.query.limit) || 30, 100);

    if (!classroomId) {
        return res.status(400).json({ error: 'classroomId query param is required.' });
    }

    try {
        const snap = await db.collection('messages')
            .where('classroomId', '==', classroomId)
            .orderBy('timestamp', 'asc')
            .limitToLast(limit)
            .get();

        const messages = snap.docs.map(doc => ({ id: doc.id, ...doc.data() }));
        return res.json({ messages });
    } catch (err) {
        console.error('[messages GET]', err.message);
        return res.status(500).json({ error: err.message });
    }
});

// ════════════════════════════════════════════════════════════
//  DELETE /api/messages/:id  (own message, or teacher in that classroom)
// ════════════════════════════════════════════════════════════
router.delete('/:id', verifyToken, async (req, res) => {
    const { id } = req.params;

    try {
        const snap = await db.collection('messages').doc(id).get();
        if (!snap.exists) return res.status(404).json({ error: 'Message not found.' });

        const data = snap.data();
        const uid = req.user.uid;

        // Allow delete if: sender is this user, OR this user is the teacher of the classroom
        let canDelete = data.senderId === uid;

        if (!canDelete) {
            const clsSnap = await db.collection('classrooms').doc(data.classroomId).get();
            if (clsSnap.exists && clsSnap.data().teacherId === uid) {
                canDelete = true;
            }
        }

        if (!canDelete) {
            return res.status(403).json({ error: 'Forbidden: you cannot delete this message.' });
        }

        await db.collection('messages').doc(id).delete();
        return res.json({ message: 'Message deleted.' });
    } catch (err) {
        console.error('[messages DELETE]', err.message);
        return res.status(500).json({ error: err.message });
    }
});

module.exports = router;
