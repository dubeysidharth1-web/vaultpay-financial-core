import assert from 'node:assert/strict';
import fs from 'node:fs';
import http from 'node:http';
import os from 'node:os';
import path from 'node:path';
import { after, before, describe, it } from 'node:test';
import Stripe from 'stripe';

// Configure isolated test environment BEFORE importing app/config
const testTmpDir = fs.mkdtempSync(path.join(os.tmpdir(), 'vaultpay-sec-test-'));
process.env.NODE_ENV = 'test';
process.env.SQLITE_PATH = ':memory:';
process.env.JWT_SECRET = 'test_super_secret_jwt_key_at_least_32_characters_long_12345';
process.env.STRIPE_WEBHOOK_SECRET = 'whsec_test_vaultpay_hmac_secret_987654321';
process.env.RECEIPTS_DIR = path.join(testTmpDir, 'receipts');
process.env.EMAIL_ARCHIVE_DIR = path.join(testTmpDir, 'emails');

const { createApp } = await import('../src/app.js');
const { initDb, closeDb } = await import('../src/db.js');
const { seedDatabase, SEED_CREDENTIALS } = await import('../src/seed.js');

let server;
let baseUrl;
let adminToken;
let clientAToken;
let clientBToken;

async function api(path, { method = 'GET', token = null, body = undefined, headers = {} } = {}) {
  const reqHeaders = { ...headers };
  if (token) reqHeaders.Authorization = `Bearer ${token}`;
  let payload;
  if (body !== undefined) {
    if (Buffer.isBuffer(body) || typeof body === 'string') {
      payload = body;
      if (!reqHeaders['Content-Type']) reqHeaders['Content-Type'] = 'application/json';
    } else {
      payload = JSON.stringify(body);
      reqHeaders['Content-Type'] = 'application/json';
    }
  }
  const res = await fetch(`${baseUrl}${path}`, { method, headers: reqHeaders, body: payload });
  const contentType = res.headers.get('content-type') || '';
  const data = contentType.includes('application/json')
    ? await res.json()
    : Buffer.from(await res.arrayBuffer());
  return { status: res.status, headers: res.headers, data };
}

before(async () => {
  await initDb(':memory:');
  await seedDatabase({ silent: true });

  const app = createApp();
  server = http.createServer(app);
  await new Promise((resolve) => server.listen(0, '127.0.0.1', resolve));
  const addr = server.address();
  baseUrl = `http://127.0.0.1:${addr.port}`;

  const adminLogin = await api('/api/auth/login', { method: 'POST', body: SEED_CREDENTIALS.admin });
  assert.equal(adminLogin.status, 200);
  adminToken = adminLogin.data.token;

  const clientALogin = await api('/api/auth/login', { method: 'POST', body: SEED_CREDENTIALS.clientA });
  assert.equal(clientALogin.status, 200);
  clientAToken = clientALogin.data.token;

  const clientBLogin = await api('/api/auth/login', { method: 'POST', body: SEED_CREDENTIALS.clientB });
  assert.equal(clientBLogin.status, 200);
  clientBToken = clientBLogin.data.token;
});

after(() => {
  server?.close();
  closeDb();
  fs.rmSync(testTmpDir, { recursive: true, force: true });
});

describe('VaultPay Zero-Trust Security Audit', () => {
  it('blocks unauthenticated requests with 401', async () => {
    const res1 = await api('/api/invoices');
    const res2 = await api('/api/invoices/1');
    const res3 = await api('/api/admin/dashboard');
    assert.equal(res1.status, 401);
    assert.equal(res2.status, 401);
    assert.equal(res3.status, 401);
  });

  it('rejects tampered and alg:none JWT tokens with 401', async () => {
    const forgedHeader = Buffer.from(JSON.stringify({ alg: 'none', typ: 'JWT' })).toString('base64url');
    const forgedBody = Buffer.from(JSON.stringify({ sub: '1', role: 'admin', email: 'evil@attacker.com' })).toString('base64url');
    const res = await api('/api/admin/dashboard', { token: `${forgedHeader}.${forgedBody}.` });
    assert.equal(res.status, 401);
  });

  it('prevents IDOR: Client A cannot view, download PDF, or checkout Client B invoice (403)', async () => {
    // Invoice 4 belongs to Client B (Apex Global Ventures)
    const detail = await api('/api/invoices/4', { token: clientAToken });
    const pdf = await api('/api/invoices/4/pdf', { token: clientAToken });
    const checkout = await api('/api/invoices/4/checkout', { method: 'POST', token: clientAToken });
    assert.equal(detail.status, 403);
    assert.equal(pdf.status, 403);
    assert.equal(checkout.status, 403);
  });

  it('scopes GET /api/invoices strictly to authenticated client even if ?clientId is spoofed', async () => {
    const res = await api('/api/invoices?clientId=3', { token: clientAToken });
    assert.equal(res.status, 200);
    assert.ok(res.data.invoices.length > 0);
    for (const inv of res.data.invoices) {
      assert.equal(inv.clientEmail, SEED_CREDENTIALS.clientA.email);
    }
  });

  it('blocks Client role from all Admin routes (403 Forbidden)', async () => {
    const dash = await api('/api/admin/dashboard', { token: clientAToken });
    const clients = await api('/api/admin/clients', { token: clientAToken });
    const audit = await api('/api/admin/audit-logs', { token: clientAToken });
    const createInv = await api('/api/invoices', {
      method: 'POST',
      token: clientAToken,
      body: {
        clientId: 2,
        title: 'Spoofed Invoice',
        dueDate: '2026-12-31',
        lineItems: [{ description: 'Hack', quantity: 1, unitPriceDollars: 100 }],
      },
    });
    assert.equal(dash.status, 403);
    assert.equal(clients.status, 403);
    assert.equal(audit.status, 403);
    assert.equal(createInv.status, 403);
  });

  it('allows Admin to create an invoice and rejects spoofed status:Paid fields', async () => {
    const spoofAttempt = await api('/api/invoices', {
      method: 'POST',
      token: adminToken,
      body: {
        clientId: 2,
        title: 'Fraud Test',
        dueDate: '2026-12-31',
        status: 'Paid',
        lineItems: [{ description: 'Service', quantity: 1, unitPriceDollars: 5000 }],
      },
    });
    assert.equal(spoofAttempt.status, 400);

    const validCreate = await api('/api/invoices', {
      method: 'POST',
      token: adminToken,
      body: {
        clientId: 2,
        title: 'Security Architecture Review',
        dueDate: '2027-01-20',
        taxRatePercent: 0,
        lineItems: [{ description: 'Zero-Trust Threat Modeling', quantity: 1, unitPriceDollars: 10000 }],
      },
    });
    assert.equal(validCreate.status, 201);
    assert.equal(validCreate.data.invoice.status, 'Unpaid');
    assert.equal(validCreate.data.invoice.amountCents, 1000000);
  });

  it('generates a valid PDF binary for authorized owner', async () => {
    const pdfRes = await api('/api/invoices/1/pdf', { token: clientAToken });
    assert.equal(pdfRes.status, 200);
    assert.equal(pdfRes.headers.get('content-type'), 'application/pdf');
    assert.ok(pdfRes.data.subarray(0, 4).toString('ascii') === '%PDF');
  });

  it('rejects unsigned or tampered Stripe webhooks (400) without marking invoice Paid', async () => {
    const rawPayload = JSON.stringify({
      id: 'evt_tampered_001',
      type: 'checkout.session.completed',
      data: { object: { id: 'cs_fake', amount_total: 1850000, currency: 'usd', metadata: { invoiceId: '1' } } },
    });

    const missingSig = await api('/api/webhooks/stripe', { method: 'POST', body: rawPayload });
    assert.equal(missingSig.status, 400);

    const badSig = await api('/api/webhooks/stripe', {
      method: 'POST',
      body: rawPayload,
      headers: { 'Stripe-Signature': 't=12345,v1=deadbeefdeadbeef' },
    });
    assert.equal(badSig.status, 400);

    const checkInv = await api('/api/invoices/1', { token: clientAToken });
    assert.equal(checkInv.data.invoice.status, 'Unpaid');
  });

  it('rejects cryptographically signed webhook with mismatched payment amount', async () => {
    const payload = JSON.stringify({
      id: 'evt_mismatch_001',
      type: 'checkout.session.completed',
      data: {
        object: {
          id: 'cs_underpaid',
          payment_intent: 'pi_underpaid',
          amount_total: 100, // $1.00 instead of $18,500.00!
          currency: 'usd',
          metadata: { invoiceId: '1' },
        },
      },
    });
    const sig = Stripe.webhooks.generateTestHeaderString({
      payload,
      secret: process.env.STRIPE_WEBHOOK_SECRET,
    });
    const res = await api('/api/webhooks/stripe', {
      method: 'POST',
      body: payload,
      headers: { 'Stripe-Signature': sig },
    });
    assert.equal(res.status, 400);

    const checkInv = await api('/api/invoices/1', { token: clientAToken });
    assert.equal(checkInv.data.invoice.status, 'Unpaid');
  });

  it('verifies valid Stripe webhook, marks invoice Paid, generates PDF receipt, logs email, and prevents replay', async () => {
    const payload = JSON.stringify({
      id: 'evt_valid_inv1_001',
      type: 'checkout.session.completed',
      data: {
        object: {
          id: 'cs_test_verified_001',
          payment_intent: 'pi_test_verified_001',
          amount_total: 1850000,
          currency: 'usd',
          metadata: { invoiceId: '1' },
        },
      },
    });
    const sig = Stripe.webhooks.generateTestHeaderString({
      payload,
      secret: process.env.STRIPE_WEBHOOK_SECRET,
    });

    const first = await api('/api/webhooks/stripe', {
      method: 'POST',
      body: payload,
      headers: { 'Stripe-Signature': sig },
    });
    assert.equal(first.status, 200);
    assert.equal(first.data.handled, true);

    const invAfter = await api('/api/invoices/1', { token: clientAToken });
    assert.equal(invAfter.data.invoice.status, 'Paid');
    assert.equal(invAfter.data.invoice.hasReceiptPdf, true);
    assert.equal(invAfter.data.invoice.stripePaymentIntentId, 'pi_test_verified_001');

    // Duplicate replay must be acknowledged idempotently without re-processing
    const replay = await api('/api/webhooks/stripe', {
      method: 'POST',
      body: payload,
      headers: { 'Stripe-Signature': sig },
    });
    assert.equal(replay.status, 200);
    assert.equal(replay.data.duplicate, true);

    // Paying an already-paid invoice must be rejected with 409 Conflict
    const doublePay = await api('/api/invoices/1/checkout', { method: 'POST', token: clientAToken });
    assert.equal(doublePay.status, 409);

    // Admin audit log should record IDOR blocks, signature rejection, verification, PDF & email
    const audit = await api('/api/admin/audit-logs', { token: adminToken });
    assert.equal(audit.status, 200);
    const actions = new Set(audit.data.auditLogs.map((a) => a.action));
    assert.ok(actions.has('IDOR_ATTEMPT_BLOCKED'));
    assert.ok(actions.has('ADMIN_ROUTE_FORBIDDEN'));
    assert.ok(actions.has('WEBHOOK_SIGNATURE_INVALID'));
    assert.ok(actions.has('WEBHOOK_PAYMENT_VERIFIED'));
    assert.ok(actions.has('RECEIPT_PDF_GENERATED'));
    assert.ok(actions.has('RECEIPT_EMAIL_SENT'));
    assert.ok(audit.data.emailLogs.length >= 1);
  });

  it('Client B still cannot read Client A paid receipt PDF (403)', async () => {
    const res = await api('/api/invoices/1/pdf', { token: clientBToken });
    assert.equal(res.status, 403);
  });
});
