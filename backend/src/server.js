import { createApp } from './app.js';
import { config } from './config.js';
import { initDb } from './db.js';
import { seedDatabase } from './seed.js';

async function start() {
  await initDb();
  await seedDatabase();

  const app = createApp();
  app.listen(config.port, () => {
    console.log('==============================================================');
    console.log('  VaultPay Financial Core API — Nexus Corporate Services');
    console.log(`  URL:            http://localhost:${config.port}`);
    console.log(`  Environment:    ${config.env}`);
    console.log(`  Allowed Origin: ${config.allowedOrigins.join(', ')}`);
    console.log(`  Stripe API:     ${config.stripe.isConfigured ? 'CONFIGURED' : 'NOT SET (add STRIPE_SECRET_KEY in .env)'}`);
    console.log(`  Webhook Secret: ${config.stripe.isWebhookConfigured ? 'CONFIGURED' : 'NOT SET (run stripe listen)'}`);
    console.log(`  Email Mode:     ${config.smtp.isConfigured ? 'LIVE SMTP' : 'LOCAL ARCHIVE (./storage/emails)'}`);
    console.log('==============================================================');
  });
}

start().catch((err) => {
  console.error('[FATAL] Failed to start VaultPay backend:', err);
  process.exit(1);
});
