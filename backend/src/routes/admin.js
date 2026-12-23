import { Router } from 'express';
import bcrypt from 'bcryptjs';
import { z } from 'zod';
import { queryAll, queryOne, runQuery } from '../db.js';
import { requireAuth, requireRole } from '../middleware/auth.js';
import { logAudit } from '../utils/audit.js';
import { serializeInvoice } from '../utils/format.js';

const router = Router();

// Every single /api/admin/* route strictly requires verified JWT + Admin role!
router.use(requireAuth, requireRole('admin'));

const createClientSchema = z.object({
  name: z.string().trim().min(2).max(120),
  companyName: z.string().trim().min(2).max(160),
  email: z.string().trim().email(),
  password: z.string().min(10, 'Client password must be at least 10 characters').max(120),
  title: z.string().trim().max(100).optional().default('Finance Contact'),
  address: z.string().trim().max(260).optional().default(''),
});

router.get('/dashboard', (_req, res) => {
  const totals = queryOne(`
    SELECT
      COALESCE(SUM(CASE WHEN status = 'Paid' THEN amount_cents ELSE 0 END), 0) AS total_revenue_cents,
      COALESCE(SUM(CASE WHEN status = 'Unpaid' THEN amount_cents ELSE 0 END), 0) AS outstanding_cents,
      COUNT(CASE WHEN status = 'Paid' THEN 1 END) AS paid_count,
      COUNT(CASE WHEN status = 'Unpaid' THEN 1 END) AS unpaid_count,
      COUNT(CASE WHEN status = 'Void' THEN 1 END) AS void_count,
      COUNT(*) AS total_invoices
    FROM invoices
  `);

  const clientCountRow = queryOne(`SELECT COUNT(*) AS count FROM users WHERE role = 'client'`);
  const securityBlockRow = queryOne(
    `SELECT COUNT(*) AS count FROM audit_logs WHERE status_code = 403 OR action IN ('WEBHOOK_SIGNATURE_INVALID', 'PAYMENT_AMOUNT_MISMATCH')`
  );

  // Revenue by month for dashboard chart
  const revenueByMonth = queryAll(`
    SELECT
      strftime('%Y-%m', COALESCE(paid_at, issued_date)) AS month,
      COALESCE(SUM(CASE WHEN status = 'Paid' THEN amount_cents ELSE 0 END), 0) AS collected_cents,
      COALESCE(SUM(CASE WHEN status = 'Unpaid' THEN amount_cents ELSE 0 END), 0) AS outstanding_cents
    FROM invoices
    WHERE status != 'Void'
    GROUP BY month
    ORDER BY month ASC
  `);

  const recentInvoices = queryAll(`
    SELECT i.*,
           u.name AS client_name,
           u.company_name AS client_company,
           u.email AS client_email
    FROM invoices i
    JOIN users u ON u.id = i.client_id
    ORDER BY i.created_at DESC, i.id DESC
    LIMIT 10
  `).map(serializeInvoice);

  // Average days-to-pay for settled invoices
  const paidRows = queryAll(`SELECT issued_date, paid_at FROM invoices WHERE status = 'Paid' AND paid_at IS NOT NULL`);
  let avgDaysToPay = 0;
  if (paidRows.length > 0) {
    const totalDays = paidRows.reduce((acc, r) => {
      const diffMs = new Date(r.paid_at).getTime() - new Date(r.issued_date).getTime();
      return acc + Math.max(0, diffMs / (1000 * 60 * 60 * 24));
    }, 0);
    avgDaysToPay = Number((totalDays / paidRows.length).toFixed(1));
  }

  return res.json({
    metrics: {
      totalRevenueCents: Number(totals?.total_revenue_cents || 0),
      outstandingCents: Number(totals?.outstanding_cents || 0),
      paidCount: Number(totals?.paid_count || 0),
      unpaidCount: Number(totals?.unpaid_count || 0),
      voidCount: Number(totals?.void_count || 0),
      totalInvoices: Number(totals?.total_invoices || 0),
      activeClients: Number(clientCountRow?.count || 0),
      blockedSecurityEvents: Number(securityBlockRow?.count || 0),
      avgDaysToPay,
    },
    revenueByMonth: revenueByMonth.map((m) => ({
      month: m.month,
      collectedDollars: Number((Number(m.collected_cents || 0) / 100).toFixed(2)),
      outstandingDollars: Number((Number(m.outstanding_cents || 0) / 100).toFixed(2)),
    })),
    recentInvoices,
  });
});

router.get('/clients', (_req, res) => {
  const rows = queryAll(`
    SELECT
      u.id, u.email, u.name, u.company_name, u.title, u.address, u.created_at,
      COUNT(i.id) AS invoice_count,
      COALESCE(SUM(CASE WHEN i.status = 'Paid' THEN i.amount_cents ELSE 0 END), 0) AS total_paid_cents,
      COALESCE(SUM(CASE WHEN i.status = 'Unpaid' THEN i.amount_cents ELSE 0 END), 0) AS total_outstanding_cents
    FROM users u
    LEFT JOIN invoices i ON i.client_id = u.id
    WHERE u.role = 'client'
    GROUP BY u.id
    ORDER BY u.company_name ASC
  `);

  return res.json({
    clients: rows.map((r) => ({
      id: Number(r.id),
      email: r.email,
      name: r.name,
      companyName: r.company_name,
      title: r.title,
      address: r.address,
      createdAt: r.created_at,
      invoiceCount: Number(r.invoice_count || 0),
      totalPaidCents: Number(r.total_paid_cents || 0),
      totalOutstandingCents: Number(r.total_outstanding_cents || 0),
    })),
  });
});

router.post('/clients', async (req, res) => {
  const parsed = createClientSchema.safeParse(req.body);
  if (!parsed.success) {
    return res.status(400).json({
      error: parsed.error.issues[0]?.message || 'Invalid client payload.',
    });
  }
  const { name, companyName, email, password, title, address } = parsed.data;
  const existing = queryOne(`SELECT id FROM users WHERE LOWER(email) = LOWER(?)`, [email]);
  if (existing) {
    return res.status(409).json({ error: 'A user with this email address already exists.' });
  }

  const passwordHash = await bcrypt.hash(password, 12);
  const result = runQuery(
    `INSERT INTO users (email, password_hash, name, company_name, title, role, address)
     VALUES (?, ?, ?, ?, ?, 'client', ?)`,
    [email.toLowerCase(), passwordHash, name, companyName, title, address]
  );

  logAudit({
    req,
    action: 'CLIENT_ONBOARDED',
    resourceType: 'user',
    resourceId: result.lastInsertRowid,
    statusCode: 201,
    metadata: { email: email.toLowerCase(), companyName },
  });

  return res.status(201).json({
    client: {
      id: result.lastInsertRowid,
      email: email.toLowerCase(),
      name,
      companyName,
      title,
      address,
    },
  });
});

router.get('/audit-logs', (req, res) => {
  const limit = Math.min(200, Math.max(10, Number(req.query.limit || 75)));
  const auditLogs = queryAll(
    `SELECT * FROM audit_logs ORDER BY id DESC LIMIT ?`,
    [limit]
  ).map((row) => ({
    id: Number(row.id),
    actorEmail: row.actor_email || 'anonymous',
    actorRole: row.actor_role || 'anonymous',
    action: row.action,
    resourceType: row.resource_type,
    resourceId: row.resource_id,
    statusCode: row.status_code,
    ipAddress: row.ip_address,
    metadata: row.metadata_json ? JSON.parse(row.metadata_json) : {},
    createdAt: row.created_at,
  }));

  const webhookEvents = queryAll(
    `SELECT w.*, i.invoice_number
     FROM webhook_events w
     LEFT JOIN invoices i ON i.id = w.invoice_id
     ORDER BY w.id DESC LIMIT 50`
  ).map((row) => ({
    id: Number(row.id),
    stripeEventId: row.stripe_event_id,
    eventType: row.event_type,
    invoiceId: row.invoice_id,
    invoiceNumber: row.invoice_number,
    status: row.status,
    errorMessage: row.error_message,
    processedAt: row.processed_at,
  }));

  const emailLogs = queryAll(
    `SELECT e.*, i.invoice_number
     FROM email_logs e
     LEFT JOIN invoices i ON i.id = e.invoice_id
     ORDER BY e.id DESC LIMIT 50`
  ).map((row) => ({
    id: Number(row.id),
    invoiceId: row.invoice_id,
    invoiceNumber: row.invoice_number,
    recipientEmail: row.recipient_email,
    subject: row.subject,
    transportMode: row.transport_mode,
    status: row.status,
    messageId: row.message_id,
    errorMessage: row.error_message,
    createdAt: row.created_at,
  }));

  return res.json({ auditLogs, webhookEvents, emailLogs });
});

export default router;
