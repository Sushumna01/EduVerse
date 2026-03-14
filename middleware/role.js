// ============================================================
//  middleware/role.js — Role-Based Access Control
// ============================================================
// Usage:  router.post('/classrooms', verifyToken, requireRole('teacher'), handler)
// ============================================================

'use strict';

const admin = global._admin || require('firebase-admin');
const db = global._db || admin.firestore();

/**
 * Factory: returns middleware that checks req.user.uid has the expected role
 * in the Firestore `users` collection.
 * @param {string|string[]} roles - e.g. 'teacher' or ['teacher','student']
 */
function requireRole(...roles) {
    const allowed = roles.flat();

    return async function (req, res, next) {
        if (!req.user || !req.user.uid) {
            return res.status(401).json({ error: 'Authentication required.' });
        }

        try {
            const snap = await db.collection('users').doc(req.user.uid).get();

            if (!snap.exists) {
                return res.status(403).json({ error: 'User profile not found. Please complete registration.' });
            }

            const userData = snap.data();
            req.userProfile = userData; // attach full profile for convenience

            if (!allowed.includes(userData.role)) {
                return res.status(403).json({
                    error: `Access denied. Required role: ${allowed.join(' or ')}. Your role: ${userData.role}`
                });
            }

            next();
        } catch (err) {
            console.error('[requireRole] Firestore error:', err.message);
            return res.status(500).json({ error: 'Could not verify user role.' });
        }
    };
}

module.exports = { requireRole };
