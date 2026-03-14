// ============================================================
//  routes/enrollments.js — Enrollment Endpoints
// ============================================================
//  POST /api/enrollments                    — Student enrolls in a classroom
//  GET  /api/enrollments?classroomId=<id>   — List students in a classroom
//  GET  /api/enrollments?studentId=<uid>    — List classrooms a student has joined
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
//  POST /api/enrollments  (student only, idempotent)
//  Body: { classroomId }
// ════════════════════════════════════════════════════════════
router.post(
    '/',
    verifyToken,
    requireRole('student'),
    [body('classroomId').trim().notEmpty().withMessage('classroomId is required')],
    async (req, res) => {
        const errors = validationResult(req);
        if (!errors.isEmpty()) return res.status(400).json({ errors: errors.array() });

        const uid = req.user.uid;
        const { classroomId } = req.body;
        const userData = req.userProfile;

        try {
            // 1. Confirm classroom exists
            const classSnap = await db.collection('classrooms').doc(classroomId).get();
            if (!classSnap.exists) {
                return res.status(404).json({ error: 'Classroom not found.' });
            }

            // 2. Check for existing enrollment (idempotent)
            const existing = await db.collection('enrollments')
                .where('studentId', '==', uid)
                .where('classroomId', '==', classroomId)
                .limit(1)
                .get();

            if (!existing.empty) {
                return res.status(200).json({
                    message: 'Already enrolled.',
                    enrollmentId: existing.docs[0].id,
                    alreadyEnrolled: true
                });
            }

            // 3. Create enrollment record
            const docRef = await db.collection('enrollments').add({
                studentId: uid,
                studentName: userData?.name || '',
                course: userData?.course || '',
                classroomId,
                joinCode: classSnap.data().joinCode || '',
                joinedAt: admin.firestore.FieldValue.serverTimestamp()
            });

            return res.status(201).json({
                message: 'Enrolled successfully.',
                enrollmentId: docRef.id
            });

        } catch (err) {
            console.error('[enrollments POST]', err.message);
            return res.status(500).json({ error: err.message });
        }
    }
);

// ════════════════════════════════════════════════════════════
//  GET /api/enrollments
//  Query: ?classroomId=<id>  OR  ?studentId=<uid>
// ════════════════════════════════════════════════════════════
router.get('/', verifyToken, async (req, res) => {
    const { classroomId, studentId } = req.query;

    if (!classroomId && !studentId) {
        return res.status(400).json({ error: 'Provide either classroomId or studentId as a query param.' });
    }

    try {
        let q = db.collection('enrollments');
        if (classroomId) q = q.where('classroomId', '==', classroomId);
        if (studentId) q = q.where('studentId', '==', studentId);

        const snap = await q.get();
        const enrollments = snap.docs.map(doc => ({ id: doc.id, ...doc.data() }));
        return res.json({ enrollments });
    } catch (err) {
        console.error('[enrollments GET]', err.message);
        return res.status(500).json({ error: err.message });
    }
});

module.exports = router;
