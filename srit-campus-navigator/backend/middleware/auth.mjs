import crypto from 'node:crypto';
import jwt from 'jsonwebtoken';

const ADMIN_USERNAME = process.env.ADMIN_USERNAME || 'srit_admin';
const ADMIN_PASSWORD = process.env.ADMIN_PASSWORD || 'SRIT@2026';
const JWT_SECRET = process.env.JWT_SECRET || 'srit-campus-nav-jwt-secret-change-in-prod';

function safeEqual(a, b) {
  const bufA = Buffer.from(String(a || ''), 'utf8');
  const bufB = Buffer.from(String(b || ''), 'utf8');
  if (bufA.length !== bufB.length) return false;
  return crypto.timingSafeEqual(bufA, bufB);
}

export function authenticateAdminCredentials(username, password) {
  if (!safeEqual(username, ADMIN_USERNAME) || !safeEqual(password, ADMIN_PASSWORD)) {
    return null;
  }
  const token = jwt.sign(
    { username: ADMIN_USERNAME, role: 'admin' },
    JWT_SECRET,
    { expiresIn: '8h' }
  );
  return { token, username: ADMIN_USERNAME, role: 'admin', expiresIn: '8h' };
}

export function requireAdmin(req, res, next) {
  const header = req.headers.authorization || '';
  const token = header.startsWith('Bearer ') ? header.slice(7).trim() : '';

  if (!token) {
    return res.status(401).json({
      success: false,
      error: 'Admin authentication required. Please sign in at POST /api/admin/login.',
    });
  }

  try {
    const payload = jwt.verify(token, JWT_SECRET);
    if (!payload || payload.role !== 'admin') {
      return res.status(403).json({ success: false, error: 'Forbidden: admin role required.' });
    }
    req.user = payload;
    next();
  } catch {
    return res.status(401).json({
      success: false,
      error: 'Invalid or expired admin session token.',
    });
  }
}
