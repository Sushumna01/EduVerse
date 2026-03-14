// ============================================================
//  middleware/auth.js — Firebase ID Token Verification
// ============================================================
// Adds req.user = { uid, email, role } to every protected request.
// Usage:  router.get('/protected', verifyToken, handler)
// ============================================================

'use strict';

const admin = global._admin || require('firebase-admin');

/**
 * Middleware: verify Firebase ID token from Authorization header.
 * Sets req.user = decoded token payload.
 */
async function verifyToken(req, res, next) {
    const authHeader = req.headers['authorization'] || '';

    if (!authHeader.startsWith('Bearer ')) {
        return res.status(401).json({ error: 'Missing or malformed Authorization header. Expected: Bearer <idToken>' });
    }

    const idToken = authHeader.split('Bearer ')[1].trim();

    try {
        const decoded = await admin.auth().verifyIdToken(idToken);
        req.user = decoded; // { uid, email, name, ... }
        next();
    } catch (err) {
        console.warn('[verifyToken] Token invalid:', err.code || err.message);
        return res.status(401).json({ error: 'Invalid or expired token. Please log in again.' });
    }
}

module.exports = { verifyToken };
