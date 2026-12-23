# Prompts.md — AI Transparency & Engineering Decisions

This document transparently logs how AI assistance was utilized during the development of **VaultPay Financial Core** (Nexus Corporate Services — Sprint 20 Final Deliverable), focusing specifically on the security-critical components required by Technical Management: **Stripe Webhook cryptographic verification**, **dynamic PDF receipt generation**, **IDOR prevention**, and **double-charge idempotency**.

---

## 1. Zero-Trust Backend Architecture & IDOR Prevention
- **Goal:** Prevent Insecure Direct Object Reference (IDOR) vulnerabilities and enforce strict Role-Based Access Control (RBAC) across every API endpoint, not just in the UI.
- **Implementation Reviewed & Verified:**
  - `backend/src/middleware/auth.js`: Pins `algorithms: ['HS256']` in `jwt.verify()` to prevent `alg: none` and key-confusion attacks; validates `issuer` and `audience`; re-fetches the user row from SQLite on every request so revoked/modified accounts are rejected immediately.
  - `backend/src/routes/invoices.js`: Shared `assertInvoiceAccess()` guard enforces `req.user.role === 'admin' || invoice.client_id === req.user.id` across `GET /api/invoices/:id`, `GET /api/invoices/:id/pdf`, and `POST /api/invoices/:id/checkout`. Any unauthorized access returns `403 Forbidden` and logs an `IDOR_ATTEMPT_BLOCKED` entry to `audit_logs`.
  - `GET /api/invoices` strictly injects `WHERE i.client_id = ?` using `req.user.id` for non-admin sessions, ignoring any spoofed `?clientId=` query parameters.
  - Invoice creation uses a `.strict()` Zod schema (`createInvoiceSchema`) so clients cannot inject spoofed fields such as `status: "Paid"` or tampered `amountCents`. Totals are computed server-side in integer cents.

## 2. Stripe Webhook Signature Verification (`POST /api/webhooks/stripe`)
- **Problem:** Express's global `express.json()` parses and mutates the request body into a JavaScript object, which breaks Stripe's HMAC-SHA256 signature verification because the exact raw byte sequence is required.
- **Prompt Summary / Pattern Applied:**
  > *"Ensure the Express Stripe webhook endpoint preserves the raw JSON Buffer before `express.json()` runs, validates `Stripe-Signature` mathematically using `stripe.webhooks.constructEvent`, enforces replay protection using `stripe_event_id` uniqueness, and verifies `amount_total` and `currency` match the database invoice before setting `status = 'Paid'`."*
- **Implementation:**
  - `backend/src/app.js`: Mounts `app.use('/api/webhooks', express.raw({ type: 'application/json', limit: '2mb' }), webhookRoutes)` strictly **before** `app.use(express.json())`.
  - `backend/src/services/stripeService.js`: Calls `Stripe.webhooks.constructEvent(rawBodyBuffer, signatureHeader, secret)` and rejects missing/tampered signatures with `400 Bad Request`.
  - `backend/src/routes/webhooks.js`: Performs replay-attack deduplication via `webhook_events.stripe_event_id UNIQUE`, verifies `paidAmountCents === invoice.amount_cents` and currency match, updates status atomically inside `withTransaction()`, then triggers PDF generation and Nodemailer dispatch.

## 3. Dynamic PDF Receipt Generation (`pdfkit`)
- **Problem:** Generating an executive-grade B2B receipt PDF with a crisp corporate logo, aligned financial columns, a tilted `PAID` stamp overlay, and cryptographic verification metadata without relying on headless Chromium (which is heavy on free-tier hosting like Render).
- **Prompt Summary / Pattern Applied:**
  > *"Use `pdfkit` pure vector drawing primitives to render the Nexus Corporate Services logo mark, a clean Letter-sized invoice layout with monospaced currency alignment, an angled double-bordered emerald `PAID` stamp with verification date and Stripe PaymentIntent reference, and compute a SHA-256 hash of the final PDF buffer for auditability."*
- **Implementation:**
  - `backend/src/services/pdfService.js`: Streams PDF chunks into an in-memory `Buffer`, computes its SHA-256 digest, persists paid receipts to `backend/storage/receipts/`, and serves downloads via `GET /api/invoices/:id/pdf` with `Content-Disposition: attachment` and `X-Content-Type-Options: nosniff`.

## 4. Automated Email Delivery (`nodemailer`)
- **Implementation:**
  - `backend/src/services/emailService.js`: Attaches the generated PDF buffer to a branded HTML + plain-text receipt email and sends via configured SMTP (`SMTP_HOST`, `SMTP_USER`, `SMTP_PASS`).
  - When SMTP credentials are absent during local development or CI testing, falls back cleanly to Nodemailer's `jsonTransport` and archives dispatch metadata under `backend/storage/emails/`, logging every delivery attempt to `email_logs`.

## 5. Double-Charge / Idempotency Prevention (Frontend & Backend)
- **Frontend (`frontend/src/app/invoices/[id]/page.tsx`):**
  - Uses BOTH a synchronous `useRef` lock (`payLockRef.current = true`) and React state (`initiatingPayment`) to disable the **Pay Invoice** button instantaneously on the very first click (before React even re-renders) and display a loading spinner.
  - On return from Stripe (`?payment=success`), the UI **never** marks the invoice Paid from URL params — instead it polls `GET /api/invoices/:id` every 2 seconds waiting for the server-side webhook to confirm settlement.
- **Backend (`backend/src/routes/invoices.js` & `stripeService.js`):**
  - Rejects checkout attempts on already-paid invoices with `409 Conflict`.
  - Reuses any active Checkout Session created within the last 20 minutes.
  - Sends a deterministic Stripe `idempotencyKey` on `stripe.checkout.sessions.create()`.

## 6. Automated Security Audit Suite
- `backend/tests/security.test.js` runs with Node's built-in test runner (`node --test`) and programmatically verifies:
  - `401` on unauthenticated calls and forged `alg: none` JWTs.
  - `403` IDOR blocks across invoice JSON, PDF download, and checkout routes.
  - `403` RBAC blocks when a Client attempts to hit `/api/admin/*` or `POST /api/invoices`.
  - Rejection of spoofed `status: 'Paid'` payloads.
  - Rejection (`400`) of missing/invalid Stripe signatures and underpaid signed webhooks.
  - Full end-to-end signed webhook settlement -> `Paid` status -> PDF receipt generation -> email log -> duplicate replay protection (`duplicate: true`) -> double-checkout rejection (`409`).
