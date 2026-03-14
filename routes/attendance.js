// ============================================================
//  routes/attendance.js — Attendance Endpoints
// ============================================================
//  POST /api/attendance                       — Log today's attendance (idempotent)
//  GET  /api/attendance?studentId=<uid>       — Get records for a student
//  GET  /api/attendance?classroomId=<id>      — Get records for a classroom
//  GET  /api/attendance?date=YYYY-MM-DD       — Filter by date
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
//  POST /api/attendance  (student only, idempotent — once per day per classroom)
//  Body: { classroomId? }   — omit classroomId for "general" login attendance
// ════════════════════════════════════════════════════════════
router.post(
    '/',
    verifyToken,
    requireRole('student'),
    async (req, res) => {
        const uid = req.user.uid;
        const userData = req.userProfile;
        const classroomId = (req.body.classroomId || 'general').trim();
        const today = new Date().toISOString().split('T')[0]; // YYYY-MM-DD

        // Deterministic doc ID prevents duplicates per student per day per classroom
        const docId = `${uid}_${today}_${classroomId}`;

        try {
            const ref = db.collection('attendance').doc(docId);
            const snap = await ref.get();

            if (snap.exists) {
                return res.status(200).json({
                    message: 'Attendance already recorded for today.',
                    docId,
                    alreadyLogged: true
                });
            }

            // Write attendance record
            await ref.set({
                studentId: uid,
                studentName: userData?.name || '',
                course: userData?.course || '',
                classroomId,
                date: today,
                status: 'present',
                loginTime: admin.firestore.FieldValue.serverTimestamp()
            });

            // Atomically increment counters on the user doc
            await db.collection('users').doc(uid).update({
                attendanceCount: admin.firestore.FieldValue.increment(1),
                totalClasses: admin.firestore.FieldValue.increment(1)
            });

            return res.status(201).json({
                message: 'Attendance logged.',
                docId
            });

        } catch (err) {
            console.error('[attendance POST]', err.message);
            return res.status(500).json({ error: err.message });
        }
    }
);

// ════════════════════════════════════════════════════════════
//  GET /api/attendance
//  Query params (one or more): studentId, classroomId, date
//  Ordered by date DESC, limit 50
// ════════════════════════════════════════════════════════════
router.get('/', verifyToken, async (req, res) => {
    const { studentId, classroomId, date } = req.query;

    try {
        let q = db.collection('attendance').orderBy('date', 'desc').limit(50);
        if (studentId) q = db.collection('attendance').where('studentId', '==', studentId).orderBy('date', 'desc').limit(50);
        if (classroomId) q = db.collection('attendance').where('classroomId', '==', classroomId).orderBy('date', 'desc').limit(50);
        if (date) q = db.collection('attendance').where('date', '==', date).orderBy('date', 'desc').limit(50);

        // Compound filter if both studentId and classroomId provided
        if (studentId && classroomId) {
            q = db.collection('attendance')
                .where('studentId', '==', studentId)
                .where('classroomId', '==', classroomId)
                .orderBy('date', 'desc')
                .limit(50);
        }

        const snap = await q.get();
        const records = snap.docs.map(doc => ({ id: doc.id, ...doc.data() }));
        return res.json({ records });
    } catch (err) {
        console.error('[attendance GET]', err.message);
        return res.status(500).json({ error: err.message });
    }
});

module.exports = router;
