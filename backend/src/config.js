import dotenv from 'dotenv';
import crypto from 'node:crypto';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

dotenv.config();

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const backendRoot = path.resolve(__dirname, '..');

const isProd = process.env.NODE_ENV === 'production';

// Generate an ephemeral secret ONLY for local dev if JWT_SECRET is omitted.
// In production, refuse to start without an explicit strong secret.
const rawJwtSecret = process.env.JWT_SECRET;
if (isProd && (!rawJwtSecret || rawJwtSecret.length < 32 || rawJwtSecret.includes('replace_with'))) {
  throw new Error('FATAL: JWT_SECRET must be set to a strong secret (>=32 chars) in production.');
}

const resolvedJwtSecret =
  rawJwtSecret && !rawJwtSecret.includes('replace_with')
    ? rawJwtSecret
    : crypto.randomBytes(48).toString('hex');

if (!isProd && (!rawJwtSecret || rawJwtSecret.includes('replace_with'))) {
  console.warn('[CONFIG] JWT_SECRET not set — using ephemeral dev secret (sessions reset on restart).');
}

export const config = {
  env: process.env.NODE_ENV || 'development',
  isProd,
  port: Number(process.env.PORT || 5000),
  frontendUrl: process.env.FRONTEND_URL || 'http://localhost:3000',
  allowedOrigins: (process.env.FRONTEND_URL || 'http://localhost:3000')
    .split(',')
    .map((o) => o.trim().replace(/\/$/, ''))
    .filter(Boolean),
  jwt: {
    secret: resolvedJwtSecret,
    expiresIn: process.env.JWT_EXPIRES_IN || '2h',
    issuer: process.env.JWT_ISSUER || 'vaultpay-nexus-core',
    audience: process.env.JWT_AUDIENCE || 'vaultpay-portal',
    cookieName: 'vaultpay_token',
  },
  sqlitePath:
    process.env.SQLITE_PATH === ':memory:'
      ? ':memory:'
      : path.resolve(backendRoot, process.env.SQLITE_PATH || './data/vaultpay.sqlite'),
  stripe: {
    secretKey: process.env.STRIPE_SECRET_KEY || '',
    webhookSecret: process.env.STRIPE_WEBHOOK_SECRET || '',
    isConfigured:
      Boolean(process.env.STRIPE_SECRET_KEY) &&
      !process.env.STRIPE_SECRET_KEY.includes('replace_with'),
    isWebhookConfigured:
      Boolean(process.env.STRIPE_WEBHOOK_SECRET) &&
      !process.env.STRIPE_WEBHOOK_SECRET.includes('replace_with'),
  },
  smtp: {
    host: process.env.SMTP_HOST || '',
    port: Number(process.env.SMTP_PORT || 465),
    secure: process.env.SMTP_SECURE !== 'false',
    user: process.env.SMTP_USER || '',
    pass: process.env.SMTP_PASS || '',
    from: process.env.EMAIL_FROM || 'Nexus Corporate Billing <billing@nexuscorp.us>',
    isConfigured: Boolean(process.env.SMTP_HOST && process.env.SMTP_USER && process.env.SMTP_PASS),
  },
  storage: {
    receiptsDir: path.resolve(backendRoot, process.env.RECEIPTS_DIR || './storage/receipts'),
    emailArchiveDir: path.resolve(backendRoot, process.env.EMAIL_ARCHIVE_DIR || './storage/emails'),
  },
};
