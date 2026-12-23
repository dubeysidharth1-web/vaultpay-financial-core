import bcrypt from 'bcryptjs';
import { pathToFileURL } from 'node:url';
import { closeDb, initDb, queryOne, runQuery } from './db.js';
import { savePaidReceiptPdf } from './services/pdfService.js';

export const SEED_CREDENTIALS = {
  admin: { email: 'evelyn.croft@nexuscorp.us', password: 'VaultPay#Admin2026!' },
  clientA: { email: 'finance@meridianholdings.com', password: 'ClientA#Secure2026!' },
  clientB: { email: 'ap@apexglobal.io', password: 'ClientB#Secure2026!' },
};

export async function seedDatabase({ silent = false } = {}) {
  const existingUsers = queryOne(`SELECT COUNT(*) AS count FROM users`);
  if (existingUsers && Number(existingUsers.count) > 0) {
    if (!silent) console.log('[SEED] Database already contains users — skipping seed.');
    return false;
  }

  const adminHash = await bcrypt.hash(SEED_CREDENTIALS.admin.password, 12);
  const clientAHash = await bcrypt.hash(SEED_CREDENTIALS.clientA.password, 12);
  const clientBHash = await bcrypt.hash(SEED_CREDENTIALS.clientB.password, 12);

  const adminRes = runQuery(
    `INSERT INTO users (email, password_hash, name, company_name, title, role, address)
     VALUES (?, ?, ?, ?, ?, 'admin', ?)`,
    [
      SEED_CREDENTIALS.admin.email,
      adminHash,
      'Evelyn Croft',
      'Nexus Corporate Services',
      'Chief Financial Officer',
      '350 Fifth Avenue, Suite 4800, New York, NY 10118',
    ]
  );

  const clientARes = runQuery(
    `INSERT INTO users (email, password_hash, name, company_name, title, role, address)
     VALUES (?, ?, ?, ?, ?, 'client', ?)`,
    [
      SEED_CREDENTIALS.clientA.email,
      clientAHash,
      'Marcus Vance',
      'Meridian Holdings LLC',
      'VP of Finance',
      '120 Broadway, Floor 22, New York, NY 10271',
    ]
  );

  const clientBRes = runQuery(
    `INSERT INTO users (email, password_hash, name, company_name, title, role, address)
     VALUES (?, ?, ?, ?, ?, 'client', ?)`,
    [
      SEED_CREDENTIALS.clientB.email,
      clientBHash,
      'Priya Nair',
      'Apex Global Ventures',
      'Head of Accounts Payable',
      '400 Park Avenue, Suite 1500, New York, NY 10022',
    ]
  );

  const adminId = adminRes.lastInsertRowid;
  const clientAId = clientARes.lastInsertRowid;
  const clientBId = clientBRes.lastInsertRowid;

  const invoicesToSeed = [
    {
      invoiceNumber: 'INV-2026-0001',
      clientId: clientAId,
      title: 'Q3 M&A Financial Due Diligence Retainer',
      description: 'Comprehensive buy-side financial modeling, risk assessment, and board briefing deck.',
      lineItems: [
        { description: 'Financial Due Diligence & EBITDA Normalization', quantity: 1, unitPriceCents: 1150000, amountCents: 1150000 },
        { description: 'Executive Valuation Workshop & Board Deck', quantity: 1, unitPriceCents: 700000, amountCents: 700000 },
      ],
      subtotalCents: 1850000,
      taxCents: 0,
      amountCents: 1850000,
      status: 'Unpaid',
      issuedDate: '2026-12-10',
      dueDate: '2026-12-30',
      paidAt: null,
      stripeSessionId: null,
      stripePaymentIntentId: null,
      notes: 'Pay instantly by corporate credit card via Stripe Checkout inside the VaultPay portal.',
    },
    {
      invoiceNumber: 'INV-2026-0002',
      clientId: clientAId,
      title: 'SOC 2 Type II Governance Advisory',
      description: 'Pre-audit readiness gap analysis and control remediation roadmap.',
      lineItems: [
        { description: 'Control Framework Gap Assessment', quantity: 1, unitPriceCents: 925000, amountCents: 925000 },
        { description: 'Remediation Playbook & Executive Sign-off', quantity: 1, unitPriceCents: 350000, amountCents: 350000 },
      ],
      subtotalCents: 1275000,
      taxCents: 0,
      amountCents: 1275000,
      status: 'Paid',
      issuedDate: '2026-10-05',
      dueDate: '2026-10-20',
      paidAt: '2026-10-12T15:24:11.000Z',
      stripeSessionId: 'cs_test_seed_meridian_0002',
      stripePaymentIntentId: 'pi_3QSeedMeridian0002',
      notes: 'Settled in full via VaultPay Stripe Checkout.',
    },
    {
      invoiceNumber: 'INV-2026-0003',
      clientId: clientAId,
      title: '2027 Strategic Capital Allocation Sprint',
      description: 'Multi-entity treasury forecasting and FX hedging policy architecture.',
      lineItems: [
        { description: 'Treasury Forecasting Model (5-Year)', quantity: 1, unitPriceCents: 1600000, amountCents: 1600000 },
        { description: 'FX Hedging Policy & CFO Advisory Hours', quantity: 16, unitPriceCents: 50000, amountCents: 800000 },
      ],
      subtotalCents: 2400000,
      taxCents: 0,
      amountCents: 2400000,
      status: 'Unpaid',
      issuedDate: '2026-12-18',
      dueDate: '2027-01-10',
      paidAt: null,
      stripeSessionId: null,
      stripePaymentIntentId: null,
      notes: 'High-value advisory tranche. Instant card settlement available.',
    },
    {
      invoiceNumber: 'INV-2026-0004',
      clientId: clientBId,
      title: 'Enterprise Post-Merger ERP Integration',
      description: 'Chart-of-accounts consolidation and automated AP/AR workflow migration.',
      lineItems: [
        { description: 'ERP Consolidation Architecture Blueprint', quantity: 1, unitPriceCents: 2200000, amountCents: 2200000 },
        { description: 'Automated Reconciliation Pipeline Setup', quantity: 1, unitPriceCents: 1400000, amountCents: 1400000 },
      ],
      subtotalCents: 3600000,
      taxCents: 0,
      amountCents: 3600000,
      status: 'Unpaid',
      issuedDate: '2026-12-12',
      dueDate: '2027-01-05',
      paidAt: null,
      stripeSessionId: null,
      stripePaymentIntentId: null,
      notes: 'Confidential engagement — Apex Global Ventures only.',
    },
    {
      invoiceNumber: 'INV-2026-0005',
      clientId: clientBId,
      title: 'Cross-Border Tax Structuring Engagement',
      description: 'US-EU transfer pricing documentation and quarterly compliance retainer.',
      lineItems: [
        { description: 'Transfer Pricing Study (US / EU Entities)', quantity: 1, unitPriceCents: 3000000, amountCents: 3000000 },
        { description: 'Executive Compliance Implementation', quantity: 1, unitPriceCents: 1500000, amountCents: 1500000 },
      ],
      subtotalCents: 4500000,
      taxCents: 0,
      amountCents: 4500000,
      status: 'Paid',
      issuedDate: '2026-11-02',
      dueDate: '2026-11-20',
      paidAt: '2026-11-06T18:05:44.000Z',
      stripeSessionId: 'cs_test_seed_apex_0005',
      stripePaymentIntentId: 'pi_3QSeedApex0005',
      notes: 'Paid via corporate card. Official PDF receipt archived.',
    },
  ];

  for (const inv of invoicesToSeed) {
    const res = runQuery(
      `INSERT INTO invoices (
        invoice_number, client_id, title, description, line_items_json,
        subtotal_cents, tax_cents, amount_cents, currency, status,
        issued_date, due_date, paid_at, stripe_session_id, stripe_payment_intent_id,
        notes, created_by
      ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, 'usd', ?, ?, ?, ?, ?, ?, ?, ?)`,
      [
        inv.invoiceNumber,
        inv.clientId,
        inv.title,
        inv.description,
        JSON.stringify(inv.lineItems),
        inv.subtotalCents,
        inv.taxCents,
        inv.amountCents,
        inv.status,
        inv.issuedDate,
        inv.dueDate,
        inv.paidAt,
        inv.stripeSessionId,
        inv.stripePaymentIntentId,
        inv.notes,
        adminId,
      ]
    );

    if (inv.status === 'Paid' && !silent) {
      const fullRow = queryOne(
        `SELECT i.*, u.name AS client_name, u.company_name AS client_company, u.email AS client_email, u.address AS client_address
         FROM invoices i JOIN users u ON u.id = i.client_id WHERE i.id = ?`,
        [res.lastInsertRowid]
      );
      if (fullRow) {
        const pdf = await savePaidReceiptPdf(fullRow);
        runQuery(`UPDATE invoices SET receipt_pdf_path = ?, receipt_sha256 = ? WHERE id = ?`, [
          pdf.filePath,
          pdf.sha256,
          fullRow.id,
        ]);
      }
    }
  }

  runQuery(
    `INSERT INTO webhook_events (stripe_event_id, event_type, invoice_id, payload_hash, status)
     VALUES ('evt_seed_meridian_0002', 'checkout.session.completed', 2, 'seed_hash_0002', 'processed'),
            ('evt_seed_apex_0005', 'checkout.session.completed', 5, 'seed_hash_0005', 'processed')`
  );

  runQuery(
    `INSERT INTO audit_logs (actor_user_id, actor_email, actor_role, action, resource_type, resource_id, status_code, ip_address, metadata_json)
     VALUES (?, ?, 'admin', 'SYSTEM_SEEDED', 'system', 'vaultpay', 200, '127.0.0.1', '{"message":"Initial Nexus Corporate Services dataset provisioned"}')`,
    [adminId, SEED_CREDENTIALS.admin.email]
  );

  if (!silent) {
    console.log('[SEED] VaultPay seeded successfully with:');
    console.log(`  Admin (CFO): ${SEED_CREDENTIALS.admin.email} / ${SEED_CREDENTIALS.admin.password}`);
    console.log(`  Client A:    ${SEED_CREDENTIALS.clientA.email} / ${SEED_CREDENTIALS.clientA.password}`);
    console.log(`  Client B:    ${SEED_CREDENTIALS.clientB.email} / ${SEED_CREDENTIALS.clientB.password}`);
  }
  return true;
}

// Run directly via `npm run seed`
const isMain = process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href;
if (isMain) {
  initDb()
    .then(() => seedDatabase())
    .then(() => {
      closeDb();
      process.exit(0);
    })
    .catch((err) => {
      console.error('[SEED] Error:', err);
      process.exit(1);
    });
}
