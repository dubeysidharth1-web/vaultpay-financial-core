import fs from 'node:fs';
import { Router } from 'express';
import { z } from 'zod';
import { queryAll, queryOne, runQuery } from '../db.js';
import { requireAuth, requireRole } from '../middleware/auth.js';
import { generateInvoicePdfBuffer } from '../services/pdfService.js';
import { createCheckoutSessionForInvoice } from '../services/stripeService.js';
import { logAudit } from '../utils/audit.js';
import { serializeInvoice } from '../utils/format.js';

const router = Router();

const lineItemSchema = z.object({
  description: z.string().trim().min(2, 'Line item description is required').max(240),
  quantity: z.number().finite().positive('Quantity must be greater than 0').max(10000),
  unitPriceDollars: z
    .number()
    .finite()
    .positive('Unit price must be greater than $0')
    .max(5_000_000),
});

const createInvoiceSchema = z
  .object({
    clientId: z.number().int().positive('Please select a valid client'),
    title: z.string().trim().min(3, 'Engagement title is required').max(180),
    description: z.string().trim().max(1000).optional().default(''),
    dueDate: z.string().regex(/^\d{4}-\d{2}-\d{2}$/, 'Due date must be YYYY-MM-DD'),
    taxRatePercent: z.number().finite().min(0).max(30).optional().default(0),
    notes: z.string().trim().max(1000).optional().default(''),
    lineItems: z.array(lineItemSchema).min(1, 'At least one line item is required').max(25),
  })
  .strict(); // Rejects unknown fields like spoofed `status: 'Paid'` or `amountCents`!

const checkoutSchema = z
  .object({
    idempotencyKey: z.string().trim().min(6).max(120).optional(),
  })
  .optional();

function parseInvoiceId(rawId) {
  const num = Number(rawId);
  if (!Number.isInteger(num) || num <= 0) return null;
  return num;
}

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
 * Shared Zero-Trust IDOR ownership guard.
 * Blocks any client attempting to read, download, or pay an invoice they do not own.
 */
function assertInvoiceAccess(req, res, invoice, actionLabel = 'INVOICE_ACCESS') {
  if (!invoice) {
    res.status(404).json({ error: 'Invoice not found.' });
    return false;
  }

  if (req.user.role !== 'admin' && Number(invoice.client_id) !== Number(req.user.id)) {
    logAudit({
      req,
      action: 'IDOR_ATTEMPT_BLOCKED',
      resourceType: 'invoice',
      resourceId: invoice.id,
      statusCode: 403,
      metadata: {
        attemptedAction: actionLabel,
        invoiceNumber: invoice.invoice_number,
        ownerClientId: invoice.client_id,
        requesterId: req.user.id,
      },
    });
    res.status(403).json({
      error: 'Forbidden: you do not have permission to access this invoice.',
    });
    return false;
  }

  return true;
}

// All invoice endpoints require a verified JWT
router.use(requireAuth);

/**
 * GET /api/invoices
 * - Admin: sees all invoices (with optional ?status= or ?clientId= filter)
 * - Client: strictly scoped in SQL to `WHERE i.client_id = req.user.id` (ignores query clientId!)
 */
router.get('/', (req, res) => {
  const conditions = [];
  const params = [];

  if (req.user.role === 'admin') {
    if (req.query.clientId) {
      const cid = Number(req.query.clientId);
      if (Number.isInteger(cid) && cid > 0) {
        conditions.push('i.client_id = ?');
        params.push(cid);
      }
    }
  } else {
    conditions.push('i.client_id = ?');
    params.push(req.user.id);
  }

  if (req.query.status && ['Unpaid', 'Paid', 'Void'].includes(String(req.query.status))) {
    conditions.push('i.status = ?');
    params.push(String(req.query.status));
  }

  const whereClause = conditions.length > 0 ? `WHERE ${conditions.join(' AND ')}` : '';
  const rows = queryAll(
    `SELECT i.*,
            u.name AS client_name,
            u.company_name AS client_company,
            u.email AS client_email,
            u.address AS client_address
     FROM invoices i
     JOIN users u ON u.id = i.client_id
     ${whereClause}
     ORDER BY i.created_at DESC, i.id DESC`,
    params
  );

  // Also return client-scoped summary metrics
  const invoices = rows.map(serializeInvoice);
  const summary = invoices.reduce(
    (acc, inv) => {
      if (inv.status === 'Paid') {
        acc.totalPaidCents += inv.amountCents;
        acc.paidCount += 1;
      } else if (inv.status === 'Unpaid') {
        acc.totalOutstandingCents += inv.amountCents;
        acc.unpaidCount += 1;
      }
      return acc;
    },
    { totalPaidCents: 0, totalOutstandingCents: 0, paidCount: 0, unpaidCount: 0 }
  );

  return res.json({ invoices, summary });
});

/**
 * POST /api/invoices — Admin only!
 * Server computes subtotal, tax, and total strictly from line items.
 * New invoices ALWAYS start with status = 'Unpaid'.
 */
router.post('/', requireRole('admin'), (req, res) => {
  const parsed = createInvoiceSchema.safeParse(req.body);
  if (!parsed.success) {
    return res.status(400).json({
      error: parsed.error.issues[0]?.message || 'Invalid invoice payload.',
      issues: parsed.error.issues,
    });
  }

  const data = parsed.data;
  const client = queryOne(
    `SELECT id, name, email, company_name FROM users WHERE id = ? AND role = 'client'`,
    [data.clientId]
  );
  if (!client) {
    return res.status(404).json({ error: 'Selected client account does not exist.' });
  }

  // Server-authoritative math in integer cents (zero floating-point drift)
  const normalizedItems = data.lineItems.map((item) => {
    const unitPriceCents = Math.round(item.unitPriceDollars * 100);
    const amountCents = Math.round(item.quantity * unitPriceCents);
    return {
      description: item.description,
      quantity: item.quantity,
      unitPriceCents,
      amountCents,
    };
  });

  const subtotalCents = normalizedItems.reduce((sum, item) => sum + item.amountCents, 0);
  const taxCents = Math.round(subtotalCents * (data.taxRatePercent / 100));
  const totalCents = subtotalCents + taxCents;

  if (totalCents <= 0) {
    return res.status(400).json({ error: 'Invoice total must be greater than $0.00.' });
  }

  // Generate sequential human-readable invoice number (INV-YYYY-XXXX)
  const year = new Date().getUTCFullYear();
  const maxRow = queryOne(`SELECT MAX(id) AS max_id FROM invoices`);
  const nextSeq = Number(maxRow?.max_id || 0) + 1;
  const invoiceNumber = `INV-${year}-${String(nextSeq).padStart(4, '0')}`;
  const issuedDate = new Date().toISOString().slice(0, 10);

  const insertRes = runQuery(
    `INSERT INTO invoices (
      invoice_number, client_id, title, description, line_items_json,
      subtotal_cents, tax_cents, amount_cents, currency, status,
      issued_date, due_date, notes, created_by
    ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, 'usd', 'Unpaid', ?, ?, ?, ?)`,
    [
      invoiceNumber,
      client.id,
      data.title,
      data.description,
      JSON.stringify(normalizedItems),
      subtotalCents,
      taxCents,
      totalCents,
      issuedDate,
      data.dueDate,
      data.notes,
      req.user.id,
    ]
  );

  const created = fetchInvoiceWithClient(insertRes.lastInsertRowid);

  logAudit({
    req,
    action: 'INVOICE_CREATED',
    resourceType: 'invoice',
    resourceId: created.id,
    statusCode: 201,
    metadata: {
      invoiceNumber,
      clientId: client.id,
      clientEmail: client.email,
      amountCents: totalCents,
    },
  });

  return res.status(201).json({ invoice: serializeInvoice(created) });
});

/**
 * GET /api/invoices/:id — Zero-Trust IDOR protected
 */
router.get('/:id', (req, res) => {
  const invoiceId = parseInvoiceId(req.params.id);
  if (!invoiceId) {
    return res.status(400).json({ error: 'Invalid invoice identifier.' });
  }

  const invoice = fetchInvoiceWithClient(invoiceId);
  if (!assertInvoiceAccess(req, res, invoice, 'GET_INVOICE')) return;

  return res.json({ invoice: serializeInvoice(invoice) });
});

/**
 * GET /api/invoices/:id/pdf — Zero-Trust IDOR protected PDF Vault download
 */
router.get('/:id/pdf', async (req, res) => {
  const invoiceId = parseInvoiceId(req.params.id);
  if (!invoiceId) {
    return res.status(400).json({ error: 'Invalid invoice identifier.' });
  }

  const invoice = fetchInvoiceWithClient(invoiceId);
  if (!assertInvoiceAccess(req, res, invoice, 'DOWNLOAD_PDF')) return;

  try {
    let pdfBuffer;
    if (invoice.status === 'Paid' && invoice.receipt_pdf_path && fs.existsSync(invoice.receipt_pdf_path)) {
      pdfBuffer = fs.readFileSync(invoice.receipt_pdf_path);
    } else {
      const generated = await generateInvoicePdfBuffer(invoice);
      pdfBuffer = generated.buffer;
    }

    const prefix = invoice.status === 'Paid' ? 'Nexus-Receipt' : 'Nexus-Invoice';
    const filename = `${prefix}-${invoice.invoice_number.replace(/[^a-zA-Z0-9_-]/g, '_')}.pdf`;

    logAudit({
      req,
      action: 'PDF_DOWNLOADED',
      resourceType: 'invoice',
      resourceId: invoice.id,
      statusCode: 200,
      metadata: { invoiceNumber: invoice.invoice_number, status: invoice.status },
    });

    res.setHeader('Content-Type', 'application/pdf');
    res.setHeader('Content-Disposition', `attachment; filename="${filename}"`);
    res.setHeader('X-Content-Type-Options', 'nosniff');
    res.setHeader('Cache-Control', 'private, no-store');
    res.setHeader('Content-Length', String(pdfBuffer.length));
    return res.send(pdfBuffer);
  } catch (err) {
    console.error('[PDF] Failed to serve invoice PDF:', err);
    return res.status(500).json({ error: 'Unable to generate PDF document.' });
  }
});

/**
 * POST /api/invoices/:id/checkout — Zero-Trust Stripe Checkout Session creation
 * - Verifies ownership (IDOR check).
 * - Prevents paying already-settled or void invoices (409 Conflict).
 * - Reuses recent active Checkout Session to guarantee double-click / double-charge safety.
 * - NEVER marks the invoice as 'Paid'! Only Stripe webhook can do that.
 */
router.post('/:id/checkout', async (req, res) => {
  const invoiceId = parseInvoiceId(req.params.id);
  if (!invoiceId) {
    return res.status(400).json({ error: 'Invalid invoice identifier.' });
  }

  const parsedBody = checkoutSchema.safeParse(req.body);
  if (!parsedBody.success) {
    return res.status(400).json({ error: 'Invalid checkout request.' });
  }

  const invoice = fetchInvoiceWithClient(invoiceId);
  if (!assertInvoiceAccess(req, res, invoice, 'INITIATE_CHECKOUT')) return;

  if (invoice.status === 'Paid') {
    return res.status(409).json({
      error: 'This invoice has already been paid and settled.',
    });
  }
  if (invoice.status === 'Void') {
    return res.status(409).json({
      error: 'This invoice has been voided and cannot be paid.',
    });
  }

  // Reuse an open Checkout Session created within the last 20 minutes to prevent duplicate charges
  if (invoice.stripe_session_id && invoice.stripe_session_url && invoice.stripe_session_created_at) {
    const ageMs = Date.now() - new Date(invoice.stripe_session_created_at).getTime();
    if (Number.isFinite(ageMs) && ageMs < 20 * 60 * 1000) {
      logAudit({
        req,
        action: 'CHECKOUT_SESSION_REUSED',
        resourceType: 'invoice',
        resourceId: invoice.id,
        statusCode: 200,
        metadata: { invoiceNumber: invoice.invoice_number, sessionId: invoice.stripe_session_id },
      });
      return res.json({
        checkoutUrl: invoice.stripe_session_url,
        sessionId: invoice.stripe_session_id,
        reused: true,
      });
    }
  }

  // Bucket idempotency key per 5-minute window unless client passes explicit unique nonce
  const timeBucket = Math.floor(Date.now() / (5 * 60 * 1000));
  const idempotencyNonce = parsedBody.data?.idempotencyKey || `window_${timeBucket}`;

  try {
    const session = await createCheckoutSessionForInvoice(
      invoice,
      invoice.client_email,
      idempotencyNonce
    );

    runQuery(
      `UPDATE invoices
       SET stripe_session_id = ?,
           stripe_session_url = ?,
           stripe_session_created_at = strftime('%Y-%m-%dT%H:%M:%fZ', 'now'),
           updated_at = strftime('%Y-%m-%dT%H:%M:%fZ', 'now')
       WHERE id = ? AND status = 'Unpaid'`,
      [session.id, session.url, invoice.id]
    );

    logAudit({
      req,
      action: 'CHECKOUT_SESSION_CREATED',
      resourceType: 'invoice',
      resourceId: invoice.id,
      statusCode: 200,
      metadata: {
        invoiceNumber: invoice.invoice_number,
        sessionId: session.id,
        amountCents: invoice.amount_cents,
      },
    });

    return res.json({
      checkoutUrl: session.url,
      sessionId: session.id,
      reused: false,
    });
  } catch (err) {
    console.error('[STRIPE] Checkout session error:', err.message);
    return res.status(err.statusCode || 500).json({
      error: err.message || 'Unable to create Stripe checkout session.',
    });
  }
});

/**
 * PATCH /api/invoices/:id/void — Admin only.
 * Allows voiding an UNPAID invoice (never modifies a Paid invoice).
 */
router.patch('/:id/void', requireRole('admin'), (req, res) => {
  const invoiceId = parseInvoiceId(req.params.id);
  if (!invoiceId) {
    return res.status(400).json({ error: 'Invalid invoice identifier.' });
  }

  const invoice = fetchInvoiceWithClient(invoiceId);
  if (!invoice) {
    return res.status(404).json({ error: 'Invoice not found.' });
  }
  if (invoice.status === 'Paid') {
    return res.status(409).json({ error: 'Paid invoices cannot be voided.' });
  }

  runQuery(
    `UPDATE invoices SET status = 'Void', updated_at = strftime('%Y-%m-%dT%H:%M:%fZ', 'now') WHERE id = ?`,
    [invoiceId]
  );

  logAudit({
    req,
    action: 'INVOICE_VOIDED',
    resourceType: 'invoice',
    resourceId: invoiceId,
    statusCode: 200,
    metadata: { invoiceNumber: invoice.invoice_number },
  });

  return res.json({ invoice: serializeInvoice(fetchInvoiceWithClient(invoiceId)) });
});

export default router;
