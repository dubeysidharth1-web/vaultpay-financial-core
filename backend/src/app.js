import cookieParser from 'cookie-parser';
import cors from 'cors';
import express from 'express';
import rateLimit from 'express-rate-limit';
import helmet from 'helmet';
import { config } from './config.js';
import adminRoutes from './routes/admin.js';
import authRoutes from './routes/auth.js';
import invoiceRoutes from './routes/invoices.js';
import webhookRoutes from './routes/webhooks.js';

export function createApp() {
  const app = express();

  app.set('trust proxy', 1);
  app.disable('x-powered-by');

  app.use(
    helmet({
      crossOriginResourcePolicy: { policy: 'cross-origin' },
    })
  );

  app.use(
    cors({
      origin(origin, callback) {
        // Allow server-to-server / Postman / curl calls with no Origin header
        if (!origin) return callback(null, true);
        const normalized = origin.replace(/\/$/, '');
        if (config.allowedOrigins.includes(normalized)) {
          return callback(null, true);
        }
        return callback(new Error('Origin not allowed by VaultPay CORS policy.'));
      },
      credentials: true,
      exposedHeaders: ['Content-Disposition'],
    })
  );

  // Health probe (public, non-sensitive)
  app.get('/api/health', (_req, res) => {
    res.json({
      status: 'ok',
      service: 'VaultPay Financial Core API',
      stripeConfigured: config.stripe.isConfigured,
      webhookSecretConfigured: config.stripe.isWebhookConfigured,
      smtpMode: config.smtp.isConfigured ? 'smtp' : 'local_archive',
      timestamp: new Date().toISOString(),
    });
  });

  /**
   * CRITICAL ORDERING:
   * Mount Stripe Webhook route with `express.raw` BEFORE `express.json()`
   * so `stripe.webhooks.constructEvent` receives the exact raw request Buffer.
   */
  app.use(
    '/api/webhooks',
    express.raw({ type: 'application/json', limit: '2mb' }),
    webhookRoutes
  );

  // Body parsers for all other JSON routes
  app.use(express.json({ limit: '1mb' }));
  app.use(cookieParser());

  // Rate limiters
  const authLimiter = rateLimit({
    windowMs: 15 * 60 * 1000,
    max: config.env === 'test' ? 500 : 30,
    standardHeaders: true,
    legacyHeaders: false,
    message: { error: 'Too many authentication attempts. Please try again later.' },
  });

  const apiLimiter = rateLimit({
    windowMs: 15 * 60 * 1000,
    max: config.env === 'test' ? 1000 : 300,
    standardHeaders: true,
    legacyHeaders: false,
    message: { error: 'Rate limit exceeded. Please slow down.' },
  });

  app.use('/api/auth', authLimiter, authRoutes);
  app.use('/api/invoices', apiLimiter, invoiceRoutes);
  app.use('/api/admin', apiLimiter, adminRoutes);

  // 404 fallback
  app.use('/api/*', (_req, res) => {
    res.status(404).json({ error: 'API endpoint not found.' });
  });

  // Centralized error handler (never leaks stack traces in production)
  app.use((err, _req, res, _next) => {
    if (err?.message?.includes('CORS policy')) {
      return res.status(403).json({ error: err.message });
    }
    if (err?.type === 'entity.parse.failed') {
      return res.status(400).json({ error: 'Malformed JSON request body.' });
    }
    console.error('[ERROR]', err?.message || err);
    return res.status(err?.statusCode || 500).json({
      error: config.isProd ? 'Internal server error.' : err?.message || 'Internal server error.',
    });
  });

  return app;
}
