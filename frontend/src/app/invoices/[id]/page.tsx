'use client';

import { useCallback, useEffect, useRef, useState } from 'react';
import Link from 'next/link';
import { useParams, useRouter, useSearchParams } from 'next/navigation';
import {
  ArrowLeft,
  CheckCircle2,
  CreditCard,
  Download,
  Loader2,
  Lock,
  ShieldCheck,
  AlertCircle,
} from 'lucide-react';
import { AppShell } from '@/components/AppShell';
import { useAuth } from '@/components/AuthContext';
import { BrandLogo } from '@/components/BrandLogo';
import { RouteGuard } from '@/components/RouteGuard';
import { StatusBadge } from '@/components/StatusBadge';
import { ApiError, apiRequest, downloadInvoicePdf } from '@/lib/api';
import { formatCurrency, formatDate } from '@/lib/format';
import type { Invoice } from '@/lib/types';

function InvoiceDetailContent() {
  const { id } = useParams<{ id: string }>();
  const searchParams = useSearchParams();
  const router = useRouter();
  const { user } = useAuth();

  const [invoice, setInvoice] = useState<Invoice | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  const [downloadingPdf, setDownloadingPdf] = useState(false);

  // Double-charge protection: BOTH synchronous ref lock + disabled React state
  const payLockRef = useRef(false);
  const [initiatingPayment, setInitiatingPayment] = useState(false);

  const paymentReturnStatus = searchParams.get('payment');
  const [verifyingWebhook, setVerifyingWebhook] = useState(paymentReturnStatus === 'success');
  const [verificationTimedOut, setVerificationTimedOut] = useState(false);

  const fetchInvoice = useCallback(async () => {
    try {
      const res = await apiRequest<{ invoice: Invoice }>(`/api/invoices/${id}`);
      setInvoice(res.invoice);
      setError(null);
      return res.invoice;
    } catch (err) {
      if (err instanceof ApiError && err.status === 403) {
        // IDOR attempt blocked by backend — kick instantly to /403!
        router.replace('/403');
        return null;
      }
      setError(err instanceof Error ? err.message : 'Unable to load invoice.');
      return null;
    } finally {
      setLoading(false);
    }
  }, [id, router]);

  useEffect(() => {
    fetchInvoice();
  }, [fetchInvoice]);

  /**
   * ZERO-TRUST RETURN FROM STRIPE:
   * Never trust `?payment=success` to mark an invoice Paid!
   * Instead, poll the server every 2s until the cryptographically verified
   * Stripe Webhook updates the database to `status: 'Paid'`.
   */
  useEffect(() => {
    if (paymentReturnStatus !== 'success') return;
    if (invoice?.status === 'Paid') {
      setVerifyingWebhook(false);
      return;
    }

    let attempts = 0;
    const maxAttempts = 15; // 30 seconds
    const timer = window.setInterval(async () => {
      attempts += 1;
      const updated = await fetchInvoice();
      if (updated?.status === 'Paid') {
        setVerifyingWebhook(false);
        window.clearInterval(timer);
      } else if (attempts >= maxAttempts) {
        setVerifyingWebhook(false);
        setVerificationTimedOut(true);
        window.clearInterval(timer);
      }
    }, 2000);

    return () => window.clearInterval(timer);
  }, [paymentReturnStatus, invoice?.status, fetchInvoice]);

  async function handleDownloadPdf() {
    if (!invoice || downloadingPdf) return;
    setDownloadingPdf(true);
    setError(null);
    try {
      await downloadInvoicePdf(invoice.id, invoice.invoiceNumber);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to download PDF.');
    } finally {
      setDownloadingPdf(false);
    }
  }

  /**
   * IDIOT-PROOFED PAYMENT INITIATION:
   * - Immediately locks `payLockRef.current` synchronously before React re-renders.
   * - Disables button and displays spinner instantly to eliminate double-click charges.
   * - Sends an idempotency key so even retried requests return the same Stripe session.
   */
  async function handlePayInvoice() {
    if (!invoice || invoice.status !== 'Unpaid') return;
    if (payLockRef.current || initiatingPayment) return;

    payLockRef.current = true;
    setInitiatingPayment(true);
    setError(null);

    try {
      const idempotencyKey = `inv_${invoice.id}_${Math.floor(Date.now() / 300000)}`;
      const res = await apiRequest<{ checkoutUrl: string; sessionId: string }>(
        `/api/invoices/${invoice.id}/checkout`,
        {
          method: 'POST',
          body: { idempotencyKey },
        }
      );

      if (res.checkoutUrl) {
        window.location.href = res.checkoutUrl;
        // Keep button locked while browser navigates away
        return;
      }
      throw new Error('Stripe did not return a checkout redirect URL.');
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to initiate Stripe checkout.');
      payLockRef.current = false;
      setInitiatingPayment(false);
    }
  }

  const backHref = user?.role === 'admin' ? '/admin/dashboard' : '/portal';

  return (
    <AppShell>
      {/* Top Action Bar */}
      <div className="mb-6 flex flex-col justify-between gap-4 sm:flex-row sm:items-center">
        <Link
          href={backHref}
          className="inline-flex items-center gap-2 text-sm font-semibold text-slate-600 transition hover:text-navy"
        >
          <ArrowLeft className="h-4 w-4" />
          Back to {user?.role === 'admin' ? 'Master Dashboard' : 'Billing Vault'}
        </Link>

        {invoice && (
          <div className="flex flex-wrap items-center gap-2.5">
            <button
              onClick={handleDownloadPdf}
              disabled={downloadingPdf}
              className="vp-btn-secondary"
            >
              {downloadingPdf ? (
                <Loader2 className="h-4 w-4 animate-spin" />
              ) : (
                <Download className="h-4 w-4" />
              )}
              {downloadingPdf ? 'Preparing PDF…' : 'Download PDF'}
            </button>

            {invoice.status === 'Unpaid' && user?.role === 'client' && (
              <button
                onClick={handlePayInvoice}
                disabled={initiatingPayment}
                aria-busy={initiatingPayment}
                className="vp-btn-primary min-w-[190px] bg-emerald-700 hover:bg-emerald-800 focus:ring-emerald-600/30"
              >
                {initiatingPayment ? (
                  <>
                    <Loader2 className="h-4 w-4 animate-spin" />
                    Securing Checkout…
                  </>
                ) : (
                  <>
                    <CreditCard className="h-4 w-4" />
                    Pay Invoice ({formatCurrency(invoice.amountCents, invoice.currency)})
                  </>
                )}
              </button>
            )}
          </div>
        )}
      </div>

      {/* Zero-trust webhook confirmation banners */}
      {verifyingWebhook && invoice?.status !== 'Paid' && (
        <div className="mb-5 flex items-center gap-3 rounded-xl border border-amber-200 bg-amber-50 px-5 py-3.5 text-sm text-amber-900">
          <Loader2 className="h-5 w-5 shrink-0 animate-spin text-amber-700" />
          <div>
            <div className="font-bold">Awaiting Cryptographic Stripe Webhook Confirmation…</div>
            <div className="text-xs text-amber-800">
              VaultPay never trusts browser redirects alone. We are confirming your payment
              server-to-server before issuing the PAID stamp and PDF receipt.
            </div>
          </div>
        </div>
      )}

      {paymentReturnStatus === 'success' && invoice?.status === 'Paid' && (
        <div className="mb-5 flex items-center gap-3 rounded-xl border border-emerald-200 bg-emerald-50 px-5 py-3.5 text-sm text-emerald-900">
          <CheckCircle2 className="h-5 w-5 shrink-0 text-emerald-600" />
          <div>
            <div className="font-bold">Payment Confirmed by Stripe Webhook</div>
            <div className="text-xs text-emerald-800">
              Your official stamped PDF receipt has been generated and dispatched to{' '}
              <span className="font-mono">{invoice.clientEmail}</span>.
            </div>
          </div>
        </div>
      )}

      {verificationTimedOut && invoice?.status !== 'Paid' && (
        <div className="mb-5 flex items-center gap-3 rounded-xl border border-slate-300 bg-white px-5 py-3.5 text-sm text-slate-800">
          <AlertCircle className="h-5 w-5 shrink-0 text-amber-600" />
          <div>
            <div className="font-bold">Webhook confirmation is taking longer than usual.</div>
            <div className="text-xs text-slate-600">
              Ensure Stripe CLI is forwarding webhooks to{' '}
              <code className="rounded bg-slate-100 px-1 py-0.5 font-mono">
                /api/webhooks/stripe
              </code>{' '}
              then refresh this page.
            </div>
          </div>
        </div>
      )}

      {paymentReturnStatus === 'cancelled' && (
        <div className="mb-5 flex items-center gap-3 rounded-xl border border-slate-200 bg-white px-5 py-3 text-sm text-slate-700">
          <AlertCircle className="h-4 w-4 text-slate-500" />
          Checkout was cancelled. No charge was made to your card.
        </div>
      )}

      {error && (
        <div className="mb-5 rounded-xl border border-red-200 bg-red-50 px-5 py-3 text-sm text-red-700">
          {error}
        </div>
      )}

      {loading ? (
        <div className="flex items-center justify-center gap-2 py-20 text-sm text-slate-500">
          <Loader2 className="h-5 w-5 animate-spin text-navy" /> Opening Document Vault…
        </div>
      ) : invoice ? (
        /* Paper-style executive invoice sheet */
        <div className="relative mx-auto max-w-4xl overflow-hidden rounded-2xl border border-slate-200 bg-white shadow-elevated">
          {/* Navy + Brass header ribbon */}
          <div className="h-2 bg-navy" />
          <div className="h-0.5 bg-brass" />

          {/* Tilted authentic PAID stamp */}
          {invoice.status === 'Paid' && (
            <div className="pointer-events-none absolute right-10 top-36 rotate-[-12deg] select-none rounded-lg border-4 border-emerald-600/80 px-5 py-2 text-center opacity-90 sm:right-14 sm:top-40">
              <div className="font-mono text-2xl font-black tracking-[0.25em] text-emerald-700 sm:text-3xl">
                PAID
              </div>
              <div className="text-[10px] font-bold uppercase tracking-widest text-emerald-700">
                Verified • {formatDate(invoice.paidAt)}
              </div>
            </div>
          )}

          <div className="p-6 sm:p-10">
            {/* Invoice Header */}
            <div className="flex flex-col justify-between gap-6 border-b border-slate-200 pb-7 sm:flex-row sm:items-start">
              <div>
                <BrandLogo />
                <p className="mt-3 text-xs leading-relaxed text-slate-500">
                  Nexus Corporate Services LLC
                  <br />
                  350 Fifth Avenue, Suite 4800, New York, NY 10118
                  <br />
                  billing@nexuscorp.us
                </p>
              </div>
              <div className="sm:text-right">
                <div className="text-xs font-bold uppercase tracking-[0.16em] text-slate-400">
                  {invoice.status === 'Paid' ? 'Official Payment Receipt' : 'Tax Invoice'}
                </div>
                <div className="mt-1 font-mono text-xl font-bold text-navy">
                  {invoice.invoiceNumber}
                </div>
                <div className="mt-2.5 flex sm:justify-end">
                  <StatusBadge status={invoice.status} />
                </div>
              </div>
            </div>

            {/* Metadata Grid */}
            <div className="grid grid-cols-1 gap-6 border-b border-slate-200 py-7 sm:grid-cols-2">
              <div>
                <div className="text-[11px] font-bold uppercase tracking-wider text-slate-400">
                  Billed To
                </div>
                <div className="mt-1.5 text-base font-bold text-slate-900">
                  {invoice.clientCompany}
                </div>
                <div className="text-sm text-slate-600">{invoice.clientName}</div>
                <div className="font-mono text-xs text-slate-500">{invoice.clientEmail}</div>
                {invoice.clientAddress && (
                  <div className="mt-1 text-xs text-slate-400">{invoice.clientAddress}</div>
                )}
              </div>

              <div className="space-y-2 text-sm sm:text-right">
                <div className="flex justify-between sm:justify-end sm:gap-8">
                  <span className="text-slate-500">Issued Date</span>
                  <span className="font-medium text-slate-900">{formatDate(invoice.issuedDate)}</span>
                </div>
                <div className="flex justify-between sm:justify-end sm:gap-8">
                  <span className="text-slate-500">Due Date</span>
                  <span className="font-medium text-slate-900">{formatDate(invoice.dueDate)}</span>
                </div>
                {invoice.paidAt && (
                  <div className="flex justify-between sm:justify-end sm:gap-8">
                    <span className="text-slate-500">Paid Date</span>
                    <span className="font-semibold text-emerald-700">{formatDate(invoice.paidAt)}</span>
                  </div>
                )}
                <div className="flex justify-between sm:justify-end sm:gap-8">
                  <span className="text-slate-500">Currency</span>
                  <span className="font-mono text-xs font-semibold uppercase text-slate-900">
                    {invoice.currency}
                  </span>
                </div>
              </div>
            </div>

            {/* Engagement Box */}
            <div className="my-7 rounded-xl border border-slate-200 bg-slate-50/80 px-5 py-4">
              <div className="text-[10px] font-bold uppercase tracking-wider text-slate-400">
                Engagement Reference
              </div>
              <div className="mt-1 text-base font-bold text-navy">{invoice.title}</div>
              {invoice.description && (
                <p className="mt-1 text-xs leading-relaxed text-slate-600">{invoice.description}</p>
              )}
            </div>

            {/* Line Items Table */}
            <div className="overflow-x-auto">
              <table className="w-full text-left text-sm">
                <thead>
                  <tr className="border-b-2 border-navy text-[11px] font-bold uppercase tracking-wider text-navy">
                    <th className="py-3 pr-4">Description</th>
                    <th className="px-3 py-3 text-right">Qty</th>
                    <th className="px-3 py-3 text-right">Unit Rate</th>
                    <th className="py-3 pl-4 text-right">Amount</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100">
                  {invoice.lineItems.map((item, idx) => (
                    <tr key={idx}>
                      <td className="py-3.5 pr-4 text-sm text-slate-800">{item.description}</td>
                      <td className="whitespace-nowrap px-3 py-3.5 text-right font-mono text-xs text-slate-600">
                        {item.quantity}
                      </td>
                      <td className="whitespace-nowrap px-3 py-3.5 text-right font-mono text-xs text-slate-600">
                        {formatCurrency(item.unitPriceCents, invoice.currency)}
                      </td>
                      <td className="whitespace-nowrap py-3.5 pl-4 text-right font-mono text-sm font-semibold tabular-nums text-slate-900">
                        {formatCurrency(item.amountCents, invoice.currency)}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>

            {/* Totals Block */}
            <div className="mt-6 flex justify-end">
              <div className="w-full max-w-xs space-y-2 text-sm">
                <div className="flex justify-between text-slate-600">
                  <span>Subtotal</span>
                  <span className="font-mono tabular-nums">
                    {formatCurrency(invoice.subtotalCents, invoice.currency)}
                  </span>
                </div>
                <div className="flex justify-between text-slate-600">
                  <span>Tax</span>
                  <span className="font-mono tabular-nums">
                    {formatCurrency(invoice.taxCents, invoice.currency)}
                  </span>
                </div>
                <div className="flex items-center justify-between rounded-lg bg-navy px-4 py-3 text-white">
                  <span className="text-xs font-bold uppercase tracking-wider">
                    {invoice.status === 'Paid' ? 'Total Paid' : 'Amount Due'}
                  </span>
                  <span className="font-mono text-lg font-bold tabular-nums">
                    {formatCurrency(invoice.amountCents, invoice.currency)}
                  </span>
                </div>
              </div>
            </div>

            {/* Settlement verification footer */}
            {invoice.status === 'Paid' ? (
              <div className="mt-8 rounded-xl border border-emerald-200 bg-emerald-50 p-4">
                <div className="flex items-center gap-2 text-xs font-bold uppercase tracking-wider text-emerald-800">
                  <ShieldCheck className="h-4 w-4" />
                  Cryptographically Verified Settlement
                </div>
                <p className="mt-1 text-xs text-emerald-900">
                  Confirmed server-to-server via Stripe HMAC-SHA256 webhook.
                </p>
                <div className="mt-2 flex flex-wrap gap-x-6 gap-y-1 font-mono text-[11px] text-emerald-800">
                  <span>Payment Intent: {invoice.stripePaymentIntentId || 'Verified'}</span>
                  {invoice.receiptSha256 && (
                    <span>PDF SHA-256: {invoice.receiptSha256.slice(0, 16)}…</span>
                  )}
                </div>
              </div>
            ) : (
              <div className="mt-8 flex flex-col justify-between gap-4 rounded-xl border border-slate-200 bg-slate-50 p-4 sm:flex-row sm:items-center">
                <div className="flex items-start gap-2.5">
                  <Lock className="mt-0.5 h-4 w-4 shrink-0 text-navy" />
                  <p className="text-xs text-slate-600">
                    {invoice.notes ||
                      'Protected by VaultPay idempotent Stripe Checkout. Double-click protection is active.'}
                  </p>
                </div>
                {user?.role === 'client' && invoice.status === 'Unpaid' && (
                  <span className="shrink-0 text-[11px] font-semibold text-slate-500">
                    Use test card <code className="font-mono text-navy">4242 •••• 4242</code>
                  </span>
                )}
              </div>
            )}
          </div>
        </div>
      ) : null}
    </AppShell>
  );
}

export default function InvoiceDetailPage() {
  return (
    <RouteGuard allowedRoles={['admin', 'client']}>
      <InvoiceDetailContent />
    </RouteGuard>
  );
}
