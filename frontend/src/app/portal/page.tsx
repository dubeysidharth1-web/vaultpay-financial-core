'use client';

import { useCallback, useEffect, useState } from 'react';
import Link from 'next/link';
import {
  CheckCircle2,
  Clock,
  CreditCard,
  Download,
  FileText,
  Loader2,
  Lock,
} from 'lucide-react';
import { AppShell } from '@/components/AppShell';
import { useAuth } from '@/components/AuthContext';
import { RouteGuard } from '@/components/RouteGuard';
import { StatusBadge } from '@/components/StatusBadge';
import { apiRequest, downloadInvoicePdf } from '@/lib/api';
import { formatCurrency, formatDate } from '@/lib/format';
import type { Invoice, InvoiceSummary } from '@/lib/types';

function ClientPortalContent() {
  const { user } = useAuth();
  const [invoices, setInvoices] = useState<Invoice[]>([]);
  const [summary, setSummary] = useState<InvoiceSummary>({
    totalPaidCents: 0,
    totalOutstandingCents: 0,
    paidCount: 0,
    unpaidCount: 0,
  });
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [downloadingId, setDownloadingId] = useState<number | null>(null);

  const loadInvoices = useCallback(async () => {
    try {
      const data = await apiRequest<{ invoices: Invoice[]; summary: InvoiceSummary }>('/api/invoices');
      setInvoices(data.invoices);
      setSummary(data.summary);
      setError(null);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to load your billing history.');
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    loadInvoices();
  }, [loadInvoices]);

  async function handleDownload(inv: Invoice) {
    setDownloadingId(inv.id);
    try {
      await downloadInvoicePdf(inv.id, inv.invoiceNumber);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to download PDF.');
    } finally {
      setDownloadingId(null);
    }
  }

  return (
    <AppShell>
      <div className="flex flex-col justify-between gap-3 sm:flex-row sm:items-end">
        <div>
          <h1 className="text-2xl font-bold tracking-tight text-slate-900">
            {user?.companyName} — Billing Vault
          </h1>
          <p className="mt-1 text-sm text-slate-500">
            Secure client portal displaying exclusively your authorized invoices and verified receipts.
          </p>
        </div>
        <div className="inline-flex items-center gap-1.5 rounded-full border border-slate-200 bg-white px-3 py-1.5 text-xs font-medium text-slate-600">
          <Lock className="h-3.5 w-3.5 text-navy" />
          Scoped strictly to Account #{user?.id}
        </div>
      </div>

      {error && (
        <div className="mt-4 rounded-lg border border-red-200 bg-red-50 px-4 py-2.5 text-sm text-red-700">
          {error}
        </div>
      )}

      {loading ? (
        <div className="mt-12 flex items-center justify-center gap-2 text-sm text-slate-500">
          <Loader2 className="h-5 w-5 animate-spin text-navy" /> Loading your invoices…
        </div>
      ) : (
        <>
          <div className="mt-6 grid grid-cols-1 gap-4 sm:grid-cols-3">
            <div className="vp-card p-5">
              <div className="flex items-center justify-between text-xs font-semibold uppercase tracking-wider text-slate-500">
                <span>Amount Due</span>
                <Clock className="h-4 w-4 text-amber-600" />
              </div>
              <div className="mt-3 font-mono text-2xl font-bold tabular-nums text-slate-900">
                {formatCurrency(summary.totalOutstandingCents)}
              </div>
              <p className="mt-1 text-xs text-slate-500">
                {summary.unpaidCount} outstanding invoice{summary.unpaidCount === 1 ? '' : 's'}
              </p>
            </div>

            <div className="vp-card p-5">
              <div className="flex items-center justify-between text-xs font-semibold uppercase tracking-wider text-slate-500">
                <span>Total Paid</span>
                <CheckCircle2 className="h-4 w-4 text-emerald-600" />
              </div>
              <div className="mt-3 font-mono text-2xl font-bold tabular-nums text-emerald-700">
                {formatCurrency(summary.totalPaidCents)}
              </div>
              <p className="mt-1 text-xs text-slate-500">
                {summary.paidCount} settled receipt{summary.paidCount === 1 ? '' : 's'}
              </p>
            </div>

            <div className="vp-card p-5">
              <div className="flex items-center justify-between text-xs font-semibold uppercase tracking-wider text-slate-500">
                <span>Total Records</span>
                <FileText className="h-4 w-4 text-navy" />
              </div>
              <div className="mt-3 font-mono text-2xl font-bold tabular-nums text-slate-900">
                {invoices.length}
              </div>
              <p className="mt-1 text-xs text-slate-500">PDF receipts archived securely</p>
            </div>
          </div>

          <div className="vp-card mt-6 overflow-hidden">
            <div className="border-b border-slate-200 px-6 py-4">
              <h2 className="text-sm font-bold text-slate-900">Your Invoices & Receipts</h2>
            </div>

            <div className="overflow-x-auto">
              <table className="w-full text-left text-sm">
                <thead className="bg-slate-50 text-[11px] font-semibold uppercase tracking-wider text-slate-500">
                  <tr>
                    <th className="px-6 py-3">Invoice</th>
                    <th className="px-4 py-3">Engagement</th>
                    <th className="px-4 py-3">Issued</th>
                    <th className="px-4 py-3">Due</th>
                    <th className="px-4 py-3 text-right">Amount</th>
                    <th className="px-4 py-3">Status</th>
                    <th className="px-6 py-3 text-right">Action</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100">
                  {invoices.map((inv) => (
                    <tr key={inv.id} className="transition hover:bg-slate-50/70">
                      <td className="whitespace-nowrap px-6 py-4 font-mono text-xs font-bold text-navy">
                        <Link href={`/invoices/${inv.id}`} className="hover:underline">
                          {inv.invoiceNumber}
                        </Link>
                      </td>
                      <td className="max-w-xs truncate px-4 py-4 text-xs font-medium text-slate-900">
                        {inv.title}
                      </td>
                      <td className="whitespace-nowrap px-4 py-4 text-xs text-slate-500">
                        {formatDate(inv.issuedDate)}
                      </td>
                      <td className="whitespace-nowrap px-4 py-4 text-xs text-slate-600">
                        {formatDate(inv.dueDate)}
                      </td>
                      <td className="whitespace-nowrap px-4 py-4 text-right font-mono text-xs font-bold tabular-nums text-slate-900">
                        {formatCurrency(inv.amountCents, inv.currency)}
                      </td>
                      <td className="whitespace-nowrap px-4 py-4">
                        <StatusBadge status={inv.status} />
                      </td>
                      <td className="whitespace-nowrap px-6 py-4 text-right">
                        <div className="inline-flex items-center gap-2">
                          <button
                            onClick={() => handleDownload(inv)}
                            disabled={downloadingId === inv.id}
                            className="vp-btn-secondary px-2.5 py-1.5 text-xs"
                          >
                            {downloadingId === inv.id ? (
                              <Loader2 className="h-3.5 w-3.5 animate-spin" />
                            ) : (
                              <Download className="h-3.5 w-3.5" />
                            )}
                            PDF
                          </button>
                          <Link
                            href={`/invoices/${inv.id}`}
                            className={
                              inv.status === 'Unpaid'
                                ? 'vp-btn-primary px-3 py-1.5 text-xs'
                                : 'vp-btn-secondary px-3 py-1.5 text-xs'
                            }
                          >
                            {inv.status === 'Unpaid' && <CreditCard className="h-3.5 w-3.5" />}
                            {inv.status === 'Unpaid' ? 'Review & Pay' : 'View Receipt'}
                          </Link>
                        </div>
                      </td>
                    </tr>
                  ))}
                  {invoices.length === 0 && (
                    <tr>
                      <td colSpan={7} className="px-6 py-12 text-center text-sm text-slate-400">
                        No invoices have been issued to your account yet.
                      </td>
                    </tr>
                  )}
                </tbody>
              </table>
            </div>
          </div>
        </>
      )}
    </AppShell>
  );
}

export default function PortalPage() {
  return (
    <RouteGuard allowedRoles={['client', 'admin']}>
      <ClientPortalContent />
    </RouteGuard>
  );
}
