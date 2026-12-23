import Stripe from 'stripe';
import { config } from '../config.js';

let stripeClient = null;

export function getStripeClient() {
  if (!config.stripe.isConfigured) {
    return null;
  }
  if (!stripeClient) {
    stripeClient = new Stripe(config.stripe.secretKey, {
      apiVersion: '2025-02-24.acacia',
      appInfo: {
        name: 'VaultPay Financial Core (Nexus Corporate Services)',
        version: '1.0.0',
      },
    });
  }
  return stripeClient;
}

/**
 * Verifies a Stripe webhook event cryptographically using HMAC-SHA256.
 * Throws if signature or payload is tampered.
 */
export function verifyWebhookEvent(rawBodyBuffer, signatureHeader, secretOverride = null) {
  const secret = secretOverride || config.stripe.webhookSecret;
  if (!secret || secret.includes('replace_with')) {
    throw new Error('STRIPE_WEBHOOK_SECRET is not configured on the server.');
  }
  // `Stripe.webhooks.constructEvent` is a static helper that works even without an API key
  // (ideal for strict webhook verification tests & cold checks).
  return Stripe.webhooks.constructEvent(rawBodyBuffer, signatureHeader, secret);
}

/**
 * Creates a Stripe Checkout Session with strict idempotency key to prevent duplicate charges.
 */
export async function createCheckoutSessionForInvoice(invoice, clientEmail, idempotencyNonce) {
  const stripe = getStripeClient();
  if (!stripe) {
    const err = new Error(
      'Stripe API key is not configured. Set STRIPE_SECRET_KEY in backend/.env to enable live card checkout.'
    );
    err.statusCode = 503;
    throw err;
  }

  const returnBase = `${config.frontendUrl.replace(/\/$/, '')}/invoices/${invoice.id}`;
  const idempotencyKey = `vaultpay_inv_${invoice.id}_${idempotencyNonce || 'default'}`;

  const session = await stripe.checkout.sessions.create(
    {
      mode: 'payment',
      payment_method_types: ['card'],
      customer_email: clientEmail,
      client_reference_id: String(invoice.id),
      line_items: [
        {
          price_data: {
            currency: (invoice.currency || 'usd').toLowerCase(),
            unit_amount: Number(invoice.amount_cents),
            product_data: {
              name: `${invoice.invoice_number} — ${invoice.title}`,
              description: `Nexus Corporate Services B2B Invoice (${invoice.invoice_number})`,
            },
          },
          quantity: 1,
        },
      ],
      metadata: {
        invoiceId: String(invoice.id),
        invoiceNumber: invoice.invoice_number,
        clientId: String(invoice.client_id),
      },
      payment_intent_data: {
        metadata: {
          invoiceId: String(invoice.id),
          invoiceNumber: invoice.invoice_number,
          clientId: String(invoice.client_id),
        },
      },
      success_url: `${returnBase}?payment=success&session_id={CHECKOUT_SESSION_ID}`,
      cancel_url: `${returnBase}?payment=cancelled`,
    },
    { idempotencyKey }
  );

  return session;
}
