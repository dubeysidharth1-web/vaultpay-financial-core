import crypto from 'node:crypto';
import { Router } from 'express';
import { queryOne, runQuery, withTransaction } from '../db.js';
import { sendPaymentReceiptEmail } from '../services/emailService.js';
import { savePaidReceiptPdf } from '../services/pdfService.js';
import { verifyWebhookEvent } from '../services/stripeService.js';
import { logAudit } from '../utils/audit.js';
import { formatCurrency } from '../utils/format.js';

const router = Router();

function fetchInvoiceWithClient(invoiceId) {
  return queryOne(
    `SELECT i.*,
            u.name AS client_name,
            u.company_name AS client_company,
            u.email AS client_email,
            u.address AS client_address
     FROM invoices i
     JOIN users u ON u.id = i.client_id
     WHERE i.id = ?`,
    [invoiceId]
  );
}

/**
 * POST /api/webhooks/stripe
 * THE SINGLE SOURCE OF TRUTH FOR PAYMENT SETTLEMENT.
 *
 * Expects `req.body` to be a raw Buffer (mounted with express.raw BEFORE express.json()).
 * 1. Mathematically verifies HMAC-SHA256 Stripe signature via `stripe.webhooks.constructEvent`.
 * 2. Enforces idempotency via `webhook_events.stripe_event_id UNIQUE`.
 * 3. Validates exact paid amount and currency against DB record.
 * 4. Transitions invoice to `Paid` inside an atomic SQLite transaction.
 * 5. Generates official PDF receipt with Nexus logo & PAID stamp.
 * 6. Emails PDF receipt via Nodemailer to the client's registered email address.
 */
router.post('/stripe', async (req, res) => {
  const sig = req.headers['stripe-signature'];

  if (!sig) {
    logAudit({
      req,
      action: 'WEBHOOK_SIGNATURE_MISSING',
      resourceType: 'webhook',
      resourceId: 'stripe',
      statusCode: 400,
    });
    return res.status(400).json({ error: 'Missing Stripe-Signature header.' });
  }

  if (!Buffer.isBuffer(req.body)) {
    console.error('[WEBHOOK] Expected raw Buffer body — check Express middleware ordering!');
    return res.status(400).json({ error: 'Webhook endpoint requires raw JSON body.' });
  }

  let event;
  try {
    event = verifyWebhookEvent(req.body, sig);
  } catch (err) {
    logAudit({
      req,
      action: 'WEBHOOK_SIGNATURE_INVALID',
      resourceType: 'webhook',
      resourceId: 'stripe',
      statusCode: 400,
      metadata: { reason: err.message },
    });
    return res.status(400).json({ error: `Webhook signature verification failed: ${err.message}` });
  }

  const payloadHash = crypto.createHash('sha256').update(req.body).digest('hex');

  // Replay attack / duplicate delivery protection
  const existingEvent = queryOne(
    `SELECT id, status FROM webhook_events WHERE stripe_event_id = ?`,
    [event.id]
  );
  if (existingEvent) {
    console.log(`[WEBHOOK] Duplicate Stripe event ignored safely: ${event.id} (${event.type})`);
    return res.status(200).json({ received: true, duplicate: true });
  }

  console.log(`[WEBHOOK] Verified Stripe event ${event.id} (${event.type})`);

  try {
    if (event.type === 'checkout.session.completed' || event.type === 'payment_intent.succeeded') {
      const obj = event.data.object;
      const metadataInvoiceId = Number(obj.metadata?.invoiceId || obj.client_reference_id);
      const paymentIntentId =
        event.type === 'payment_intent.succeeded' ? obj.id : obj.payment_intent || null;
      const sessionId = event.type === 'checkout.session.completed' ? obj.id : null;

      let invoice = Number.isInteger(metadataInvoiceId) && metadataInvoiceId > 0
        ? fetchInvoiceWithClient(metadataInvoiceId)
        : null;

      if (!invoice && sessionId) {
        const bySession = queryOne(`SELECT id FROM invoices WHERE stripe_session_id = ?`, [sessionId]);
        if (bySession) invoice = fetchInvoiceWithClient(bySession.id);
      }

      if (!invoice) {
        runQuery(
          `INSERT INTO webhook_events (stripe_event_id, event_type, payload_hash, status, error_message)
           VALUES (?, ?, ?, 'ignored_no_invoice', ?)`,
          [event.id, event.type, payloadHash, 'No matching invoice found for event metadata']
        );
        return res.status(200).json({ received: true, handled: false, reason: 'invoice_not_found' });
      }

      // Guard against tampered/underpaid settlement amounts
      const paidAmountCents = Number(
        event.type === 'checkout.session.completed' ? obj.amount_total : obj.amount_received ?? obj.amount
      );
      const paidCurrency = String(obj.currency || '').toLowerCase();

      if (
        paidAmountCents !== Number(invoice.amount_cents) ||
        paidCurrency !== String(invoice.currency || 'usd').toLowerCase()
      ) {
        runQuery(
          `INSERT INTO webhook_events (stripe_event_id, event_type, invoice_id, payload_hash, status, error_message)
           VALUES (?, ?, ?, ?, 'amount_mismatch', ?)`,
          [
            event.id,
            event.type,
            invoice.id,
            payloadHash,
            `Expected ${invoice.amount_cents} ${invoice.currency}, received ${paidAmountCents} ${paidCurrency}`,
          ]
        );
        logAudit({
          req,
          action: 'PAYMENT_AMOUNT_MISMATCH',
          resourceType: 'invoice',
          resourceId: invoice.id,
          statusCode: 400,
          metadata: {
            stripeEventId: event.id,
            expectedCents: invoice.amount_cents,
            receivedCents: paidAmountCents,
            expectedCurrency: invoice.currency,
            receivedCurrency: paidCurrency,
          },
        });
        return res.status(400).json({ error: 'Payment amount or currency does not match invoice.' });
      }

      // Atomic DB update: mark Paid + record event id
      const alreadyPaid = invoice.status === 'Paid';
      const paidAtIso = new Date().toISOString();

      withTransaction(() => {
        runQuery(
          `INSERT INTO webhook_events (stripe_event_id, event_type, invoice_id, payload_hash, status)
           VALUES (?, ?, ?, ?, 'processed')`,
          [event.id, event.type, invoice.id, payloadHash]
        );

        if (!alreadyPaid) {
          runQuery(
            `UPDATE invoices
             SET status = 'Paid',
                 paid_at = ?,
                 stripe_payment_intent_id = COALESCE(?, stripe_payment_intent_id),
                 stripe_session_id = COALESCE(?, stripe_session_id),
                 updated_at = strftime('%Y-%m-%dT%H:%M:%fZ', 'now')
             WHERE id = ?`,
            [paidAtIso, paymentIntentId, sessionId, invoice.id]
          );
        }
      });

      if (!alreadyPaid) {
        const paidInvoice = fetchInvoiceWithClient(invoice.id);
        console.log(
          `[DB] Invoice ${paidInvoice.invoice_number} marked PAID (${formatCurrency(paidInvoice.amount_cents, paidInvoice.currency)}) via ${event.id}`
        );

        logAudit({
          req,
          action: 'WEBHOOK_PAYMENT_VERIFIED',
          resourceType: 'invoice',
          resourceId: paidInvoice.id,
          statusCode: 200,
          metadata: {
            stripeEventId: event.id,
            eventType: event.type,
            invoiceNumber: paidInvoice.invoice_number,
            amountCents: paidInvoice.amount_cents,
            paymentIntentId,
          },
        });

        // Step 3: Generate official PDF receipt with PAID stamp
        const pdfResult = await savePaidReceiptPdf(paidInvoice);
        runQuery(
          `UPDATE invoices SET receipt_pdf_path = ?, receipt_sha256 = ? WHERE id = ?`,
          [pdfResult.filePath, pdfResult.sha256, paidInvoice.id]
        );

        logAudit({
          req,
          action: 'RECEIPT_PDF_GENERATED',
          resourceType: 'invoice',
          resourceId: paidInvoice.id,
          statusCode: 200,
          metadata: {
            invoiceNumber: paidInvoice.invoice_number,
            sizeBytes: pdfResult.sizeBytes,
            sha256: pdfResult.sha256,
          },
        });

        // Step 4: Email receipt automatically via Nodemailer
        const emailResult = await sendPaymentReceiptEmail(paidInvoice, pdfResult.buffer);
        logAudit({
          req,
          action: emailResult.ok ? 'RECEIPT_EMAIL_SENT' : 'RECEIPT_EMAIL_FAILED',
          resourceType: 'invoice',
          resourceId: paidInvoice.id,
          statusCode: emailResult.ok ? 200 : 500,
          metadata: {
            recipient: paidInvoice.client_email,
            mode: emailResult.mode,
            messageId: emailResult.messageId || null,
          },
        });
      }

      return res.status(200).json({ received: true, handled: true, invoiceId: invoice.id });
    }

    // Record other webhook event types cleanly (e.g., payment_intent.payment_failed, checkout.session.expired)
    runQuery(
      `INSERT INTO webhook_events (stripe_event_id, event_type, payload_hash, status)
       VALUES (?, ?, ?, 'logged')`,
      [event.id, event.type, payloadHash]
    );

    if (event.type === 'payment_intent.payment_failed' || event.type === 'checkout.session.expired') {
      logAudit({
        req,
        action: 'WEBHOOK_PAYMENT_NOT_COMPLETED',
        resourceType: 'webhook',
        resourceId: event.id,
        statusCode: 200,
        metadata: { eventType: event.type },
      });
    }

    return res.status(200).json({ received: true, handled: false });
  } catch (err) {
    console.error('[WEBHOOK] Error processing verified Stripe event:', err);
    return res.status(500).json({ error: 'Internal error processing webhook event.' });
  }
});

export default router;
