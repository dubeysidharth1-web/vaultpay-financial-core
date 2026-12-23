import jwt from 'jsonwebtoken';
import { config } from '../config.js';
import { queryOne } from '../db.js';
import { logAudit } from '../utils/audit.js';

export function signAuthToken(user) {
  return jwt.sign(
    {
      sub: String(user.id),
      role: user.role,
      email: user.email,
    },
    config.jwt.secret,
    {
      algorithm: 'HS256',
      expiresIn: config.jwt.expiresIn,
      issuer: config.jwt.issuer,
      audience: config.jwt.audience,
    }
  );
}

function extractToken(req) {
  const authHeader = req.headers.authorization;
  if (typeof authHeader === 'string' && authHeader.startsWith('Bearer ')) {
    const token = authHeader.slice(7).trim();
    if (token) return token;
  }
  const cookieToken = req.cookies?.[config.jwt.cookieName];
  if (typeof cookieToken === 'string' && cookieToken.trim()) {
    return cookieToken.trim();
  }
  return null;
}

/**
 * Zero-Trust Authentication Middleware.
 * - Explicitly pins HS256 to block `alg: none` and key-confusion attacks.
 * - Validates issuer, audience, and expiration.
 * - Re-fetches the user record from the database so revoked/demoted users are blocked instantly.
 */
export function requireAuth(req, res, next) {
  const token = extractToken(req);
  if (!token) {
    return res.status(401).json({
      error: 'Authentication required. Please sign in to access VaultPay.',
    });
  }

  let payload;
  try {
    payload = jwt.verify(token, config.jwt.secret, {
      algorithms: ['HS256'],
      issuer: config.jwt.issuer,
      audience: config.jwt.audience,
    });
  } catch (err) {
    logAudit({
      req,
      action: 'JWT_VERIFICATION_FAILED',
      resourceType: 'auth',
      resourceId: req.originalUrl,
      statusCode: 401,
      metadata: { reason: err.name },
    });
    return res.status(401).json({
      error: 'Invalid or expired authentication token.',
    });
  }

  const userId = Number(payload.sub);
  if (!Number.isInteger(userId) || userId <= 0) {
    return res.status(401).json({ error: 'Malformed authentication token subject.' });
  }

  const user = queryOne(
    `SELECT id, email, name, company_name, title, role, address, created_at
     FROM users WHERE id = ?`,
    [userId]
  );

  if (!user) {
    return res.status(401).json({ error: 'Account no longer exists or has been revoked.' });
  }

  // Always trust the database role over the token claim
  req.user = user;
  next();
}

/**
 * Strict Role-Based Access Control (RBAC) guard.
 * Returns 403 Forbidden and records a security audit event when role does not match.
 */
export function requireRole(...allowedRoles) {
  return (req, res, next) => {
    if (!req.user) {
      return res.status(401).json({ error: 'Authentication required.' });
    }
    if (!allowedRoles.includes(req.user.role)) {
      logAudit({
        req,
        action: 'ADMIN_ROUTE_FORBIDDEN',
        resourceType: 'endpoint',
        resourceId: `${req.method} ${req.originalUrl}`,
        statusCode: 403,
        metadata: { requiredRoles: allowedRoles, actualRole: req.user.role },
      });
      return res.status(403).json({
        error: 'Forbidden: insufficient privileges to access this resource.',
      });
    }
    next();
  };
}
