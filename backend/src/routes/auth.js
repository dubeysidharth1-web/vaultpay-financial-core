import { Router } from 'express';
import bcrypt from 'bcryptjs';
import { z } from 'zod';
import { config } from '../config.js';
import { queryOne } from '../db.js';
import { requireAuth, signAuthToken } from '../middleware/auth.js';
import { logAudit } from '../utils/audit.js';

const router = Router();

const loginSchema = z.object({
  email: z.string().trim().email('Please enter a valid work email address.'),
  password: z.string().min(1, 'Password is required.').max(200),
});

function setAuthCookie(res, token) {
  res.cookie(config.jwt.cookieName, token, {
    httpOnly: true,
    sameSite: config.isProd ? 'none' : 'lax',
    secure: config.isProd,
    maxAge: 2 * 60 * 60 * 1000, // 2 hours
    path: '/',
  });
}

router.post('/login', async (req, res) => {
  const parsed = loginSchema.safeParse(req.body);
  if (!parsed.success) {
    return res.status(400).json({
      error: parsed.error.issues[0]?.message || 'Invalid login credentials format.',
    });
  }

  const { email, password } = parsed.data;
  const user = queryOne(
    `SELECT id, email, password_hash, name, company_name, title, role, address, created_at
     FROM users WHERE LOWER(email) = LOWER(?)`,
    [email]
  );

  // Constant-time-style check: avoid trivial email enumeration
  const dummyHash = '$2a$12$C6UzMDM.H6dfI/f/IKcEeO7eL5n3N8N4Z4F7b5t4G8q6W5y6T4E4K';
  const passwordValid = await bcrypt.compare(password, user ? user.password_hash : dummyHash);

  if (!user || !passwordValid) {
    logAudit({
      req,
      action: 'LOGIN_FAILED',
      resourceType: 'auth',
      resourceId: email,
      statusCode: 401,
      metadata: { reason: user ? 'invalid_password' : 'unknown_email' },
    });
    return res.status(401).json({ error: 'Invalid email or password.' });
  }

  const token = signAuthToken(user);
  setAuthCookie(res, token);

  logAudit({
    req,
    actorUser: user,
    action: 'LOGIN_SUCCESS',
    resourceType: 'auth',
    resourceId: user.id,
    statusCode: 200,
    metadata: { role: user.role },
  });

  return res.json({
    token,
    user: {
      id: user.id,
      email: user.email,
      name: user.name,
      companyName: user.company_name,
      title: user.title,
      role: user.role,
      address: user.address,
    },
  });
});

router.post('/logout', (req, res) => {
  res.clearCookie(config.jwt.cookieName, {
    httpOnly: true,
    sameSite: config.isProd ? 'none' : 'lax',
    secure: config.isProd,
    path: '/',
  });
  return res.json({ message: 'Signed out successfully.' });
});

router.get('/me', requireAuth, (req, res) => {
  return res.json({
    user: {
      id: req.user.id,
      email: req.user.email,
      name: req.user.name,
      companyName: req.user.company_name,
      title: req.user.title,
      role: req.user.role,
      address: req.user.address,
    },
  });
});

export default router;
