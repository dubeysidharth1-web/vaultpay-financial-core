'use client';

import { useCallback, useEffect, useMemo, useState } from 'react';
import Link from 'next/link';
import {
  DollarSign,
  Clock,
  Users,
  ShieldAlert,
  Plus,
  Search,
  Download,
  ExternalLink,
  Loader2,
  Ban,
} from 'lucide-react';
import {
  BarChart,
  Bar,
  XAxis,
  YAxis,
  Tooltip,
  ResponsiveContainer,
  CartesianGrid,
} from 'recharts';
import { AppShell } from '@/components/AppShell';
import { CreateInvoiceModal } from '@/components/CreateInvoiceModal';
import { RouteGuard } from '@/components/RouteGuard';
import { StatusBadge } from '@/components/StatusBadge';
import { apiRequest, downloadInvoicePdf } from '@/lib/api';
import { formatCurrency, formatDate } from '@/lib/format';
import type { AdminDashboardResponse, ClientSummary, Invoice } from '@/lib/types';

function AdminDashboardContent() {
  const [dashboard, setDashboard] = useState<AdminDashboardResponse | null>(null);
  const [invoices, setInvoices] = useState<Invoice[]>([]);
  const [clients, setClients] = useState<ClientSummary[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  const [statusFilter, setStatusFilter] = useState<'ALL' | 'Unpaid' | 'Paid' | 'Void'>('ALL');
  const [search, setSearch] = useState('');
  const [showCreateModal, setShowCreateModal] = useState(false);
  const [downloadingId, setDownloadingId] = useState<number | null>(null);
  const [toast, setToast] = useState<string | null>(null);

  const loadData = useCallback(async () => {
    try {
      const [dashRes, invRes, clientRes] = await Promise.all([
        apiRequest<AdminDashboardResponse>('/api/admin/dashboard'),
        apiRequest<{ invoices: Invoice[] }>('/api/invoices'),
        apiRequest<{ clients: ClientSummary[] }>('/api/admin/clients'),
      ]);
      setDashboard(dashRes);
      setInvoices(invRes.invoices);
      setClients(clientRes.clients);
      setError(null);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to load dashboard.');
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    loadData();
  }, [loadData]);

  const filteredInvoices = useMemo(() => {
    return invoices.filter((inv) => {
      if (statusFilter !== 'ALL' && inv.status !== statusFilter) return false;
      if (search.trim()) {
        const q = search.trim().toLowerCase();
        return (
          inv.invoiceNumber.toLowerCase().includes(q) ||
          inv.title.toLowerCase().includes(q) ||
          (inv.clientCompany || '').toLowerCase().includes(q) ||
          (inv.clientEmail || '').toLowerCase().includes(q)
        );
      }
      return true;
    });
  }, [invoices, statusFilter, search]);

  async function handleDownload(inv: Invoice) {
    setDownloadingId(inv.id);
    try {
      await downloadInvoicePdf(inv.id, inv.invoiceNumber);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Download failed.');
    } finally {
      setDownloadingId(null);
    }
  }

  async function handleVoid(inv: Invoice) {
    if (!window.confirm(`Void invoice ${inv.invoiceNumber}? This cannot be undone.`)) return;
    try {
      await apiRequest(`/api/invoices/${inv.id}/void`, { method: 'PATCH' });
      setToast(`Invoice ${inv.invoiceNumber} marked Void.`);
      await loadData();
      window.setTimeout(() => setToast(null), 4000);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to void invoice.');
    }
  }

  const m = dashboard?.metrics;

  return (
    <AppShell>
      <div className="flex flex-col justify-between gap-4 sm:flex-row sm:items-end">
        <div>
          <h1 className="text-2xl font-bold tracking-tight text-slate-900">
            Executive Revenue Command
          </h1>
          <p className="mt-1 text-sm text-slate-500">
            Master ledger across all Nexus Corporate Services clients and engagements.
          </p>
        </div>
        <button
          onClick={() => setShowCreateModal(true)}
          className="vp-btn-primary shrink-0"
          disabled={clients.length === 0}
        >
          <Plus className="h-4 w-4" />
          Create New Invoice
        </button>
      </div>

      {toast && (
        <div className="mt-4 rounded-lg border border-emerald-200 bg-emerald-50 px-4 py-2.5 text-sm font-medium text-emerald-800">
          {toast}
        </div>
      )}

      {error && (
        <div className="mt-4 rounded-lg border border-red-200 bg-red-50 px-4 py-2.5 text-sm text-red-700">
          {error}
        </div>
      )}

      {loading ? (
        <div className="mt-12 flex items-center justify-center gap-2 text-sm text-slate-500">
          <Loader2 className="h-5 w-5 animate-spin text-navy" />
          Loading financial telemetry…
        </div>
      ) : (
        <>
          {/* KPI Grid */}
          <div className="mt-6 grid grid-cols-1 gap-4 sm:grid-cols-2 xl:grid-cols-4">
            <div className="vp-card p-5">
              <div className="flex items-center justify-between">
                <span className="text-xs font-semibold uppercase tracking-wider text-slate-500">
                  Total Revenue Collected
                </span>
                <div className="flex h-8 w-8 items-center justify-center rounded-lg bg-emerald-50 text-emerald-600">
                  <DollarSign className="h-4 w-4" />
                </div>
              </div>
              <div className="mt-3 font-mono text-2xl font-bold tabular-nums text-slate-900">
                {formatCurrency(m?.totalRevenueCents || 0)}
              </div>
              <p className="mt-1 text-xs text-slate-500">
                {m?.paidCount || 0} settled invoices • Avg {m?.avgDaysToPay || 0} days to pay
              </p>
            </div>

            <div className="vp-card p-5">
              <div className="flex items-center justify-between">
                <span className="text-xs font-semibold uppercase tracking-wider text-slate-500">
                  Outstanding Receivables
                </span>
                <div className="flex h-8 w-8 items-center justify-center rounded-lg bg-amber-50 text-amber-600">
                  <Clock className="h-4 w-4" />
                </div>
              </div>
              <div className="mt-3 font-mono text-2xl font-bold tabular-nums text-slate-900">
                {formatCurrency(m?.outstandingCents || 0)}
              </div>
              <p className="mt-1 text-xs text-slate-500">
                {m?.unpaidCount || 0} awaiting Stripe settlement
              </p>
            </div>

            <div className="vp-card p-5">
              <div className="flex items-center justify-between">
                <span className="text-xs font-semibold uppercase tracking-wider text-slate-500">
                  Active B2B Clients
                </span>
                <div className="flex h-8 w-8 items-center justify-center rounded-lg bg-slate-100 text-navy">
                  <Users className="h-4 w-4" />
                </div>
              </div>
              <div className="mt-3 font-mono text-2xl font-bold tabular-nums text-slate-900">
                {m?.activeClients || 0}
              </div>
              <Link href="/admin/clients" className="mt-1 inline-block text-xs font-semibold text-navy hover:underline">
                Manage client roster →
              </Link>
            </div>

            <div className="vp-card p-5">
              <div className="flex items-center justify-between">
                <span className="text-xs font-semibold uppercase tracking-wider text-slate-500">
                  Blocked Threats (403/Sig)
                </span>
                <div className="flex h-8 w-8 items-center justify-center rounded-lg bg-red-50 text-red-600">
                  <ShieldAlert className="h-4 w-4" />
                </div>
              </div>
              <div className="mt-3 font-mono text-2xl font-bold tabular-nums text-slate-900">
                {m?.blockedSecurityEvents || 0}
              </div>
              <Link href="/admin/audit" className="mt-1 inline-block text-xs font-semibold text-navy hover:underline">
                Inspect security audit →
              </Link>
            </div>
          </div>

          {/* Revenue Chart */}
          <div className="vp-card mt-6 p-6">
            <div className="mb-4 flex flex-wrap items-center justify-between gap-2">
              <div>
                <h2 className="text-sm font-bold text-slate-900">
                  Collected vs. Outstanding Revenue
                </h2>
                <p className="text-xs text-slate-500">Monthly cashflow visibility (USD)</p>
              </div>
              <div className="flex items-center gap-4 text-xs font-medium text-slate-600">
                <span className="flex items-center gap-1.5">
                  <span className="h-2.5 w-2.5 rounded-sm bg-navy" /> Collected
                </span>
                <span className="flex items-center gap-1.5">
                  <span className="h-2.5 w-2.5 rounded-sm bg-brass" /> Outstanding
                </span>
              </div>
            </div>
            <div className="h-60 w-full">
              <ResponsiveContainer width="100%" height="100%">
                <BarChart data={dashboard?.revenueByMonth || []} barGap={6}>
                  <CartesianGrid strokeDasharray="3 3" stroke="#E2E8F0" vertical={false} />
                  <XAxis dataKey="month" tick={{ fontSize: 12, fill: '#64748B' }} axisLine={false} tickLine={false} />
                  <YAxis
                    tickFormatter={(v) => `$${(v / 1000).toFixed(0)}k`}
                    tick={{ fontSize: 12, fill: '#64748B' }}
                    axisLine={false}
                    tickLine={false}
                  />
                  <Tooltip
                    formatter={(value: number) => [`$${value.toLocaleString('en-US', { minimumFractionDigits: 2 })}`, '']}
                    contentStyle={{
                      borderRadius: '10px',
                      border: '1px solid #E2E8F0',
                      boxShadow: '0 10px 25px -10px rgba(11,31,58,0.15)',
                      fontSize: '12px',
                    }}
                  />
                  <Bar dataKey="collectedDollars" name="Collected" fill="#0B1F3A" radius={[4, 4, 0, 0]} maxBarSize={42} />
                  <Bar dataKey="outstandingDollars" name="Outstanding" fill="#B89146" radius={[4, 4, 0, 0]} maxBarSize={42} />
                </BarChart>
              </ResponsiveContainer>
            </div>
          </div>

          {/* Master Invoice Ledger */}
          <div className="vp-card mt-6 overflow-hidden">
            <div className="flex flex-col justify-between gap-3 border-b border-slate-200 px-6 py-4 sm:flex-row sm:items-center">
              <h2 className="text-sm font-bold text-slate-900">
                Master Invoice Ledger ({filteredInvoices.length})
              </h2>
              <div className="flex flex-wrap items-center gap-2.5">
                <div className="relative">
                  <Search className="pointer-events-none absolute left-3 top-1/2 h-3.5 w-3.5 -translate-y-1/2 text-slate-400" />
                  <input
                    type="text"
                    placeholder="Search invoice, client…"
                    value={search}
                    onChange={(e) => setSearch(e.target.value)}
                    className="rounded-lg border border-slate-300 bg-white py-1.5 pl-8 pr-3 text-xs text-slate-900 placeholder:text-slate-400 focus:border-navy focus:outline-none focus:ring-2 focus:ring-navy/15"
                  />
                </div>
                <div className="flex rounded-lg border border-slate-200 bg-slate-50 p-0.5 text-xs font-semibold">
                  {(['ALL', 'Unpaid', 'Paid', 'Void'] as const).map((tab) => (
                    <button
                      key={tab}
                      onClick={() => setStatusFilter(tab)}
                      className={`rounded-md px-2.5 py-1 transition ${
                        statusFilter === tab
                          ? 'bg-white text-navy shadow-sm'
                          : 'text-slate-500 hover:text-slate-800'
                      }`}
                    >
                      {tab}
                    </button>
                  ))}
                </div>
              </div>
            </div>

            <div className="overflow-x-auto">
              <table className="w-full text-left text-sm">
                <thead className="bg-slate-50 text-[11px] font-semibold uppercase tracking-wider text-slate-500">
                  <tr>
                    <th className="px-6 py-3">Invoice</th>
                    <th className="px-4 py-3">Client</th>
                    <th className="px-4 py-3">Engagement</th>
                    <th className="px-4 py-3">Due</th>
                    <th className="px-4 py-3 text-right">Amount</th>
                    <th className="px-4 py-3">Status</th>
                    <th className="px-6 py-3 text-right">Actions</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100">
                  {filteredInvoices.map((inv) => (
                    <tr key={inv.id} className="transition hover:bg-slate-50/70">
                      <td className="whitespace-nowrap px-6 py-3.5 font-mono text-xs font-semibold text-navy">
                        <Link href={`/invoices/${inv.id}`} className="hover:underline">
                          {inv.invoiceNumber}
                        </Link>
                      </td>
                      <td className="px-4 py-3.5">
                        <div className="text-xs font-semibold text-slate-900">
                          {inv.clientCompany}
                        </div>
                        <div className="text-[11px] text-slate-500">{inv.clientEmail}</div>
                      </td>
                      <td className="max-w-xs truncate px-4 py-3.5 text-xs text-slate-700">
                        {inv.title}
                      </td>
                      <td className="whitespace-nowrap px-4 py-3.5 text-xs text-slate-600">
                        {formatDate(inv.dueDate)}
                      </td>
                      <td className="whitespace-nowrap px-4 py-3.5 text-right font-mono text-xs font-bold tabular-nums text-slate-900">
                        {formatCurrency(inv.amountCents, inv.currency)}
                      </td>
                      <td className="whitespace-nowrap px-4 py-3.5">
                        <StatusBadge status={inv.status} />
                      </td>
                      <td className="whitespace-nowrap px-6 py-3.5 text-right">
                        <div className="inline-flex items-center gap-1.5">
                          <Link
                            href={`/invoices/${inv.id}`}
                            className="rounded-md border border-slate-200 px-2 py-1 text-xs font-semibold text-slate-700 transition hover:bg-slate-100"
                            title="Open Document Vault"
                          >
                            <ExternalLink className="h-3.5 w-3.5" />
                          </Link>
                          <button
                            onClick={() => handleDownload(inv)}
                            disabled={downloadingId === inv.id}
                            className="rounded-md border border-slate-200 px-2 py-1 text-xs font-semibold text-slate-700 transition hover:bg-slate-100 disabled:opacity-50"
                            title="Download PDF"
                          >
                            {downloadingId === inv.id ? (
                              <Loader2 className="h-3.5 w-3.5 animate-spin" />
                            ) : (
                              <Download className="h-3.5 w-3.5" />
                            )}
                          </button>
                          {inv.status === 'Unpaid' && (
                            <button
                              onClick={() => handleVoid(inv)}
                              className="rounded-md border border-slate-200 px-2 py-1 text-xs font-semibold text-slate-500 transition hover:border-red-200 hover:bg-red-50 hover:text-red-600"
                              title="Void Unpaid Invoice"
                            >
                              <Ban className="h-3.5 w-3.5" />
                            </button>
                          )}
                        </div>
                      </td>
                    </tr>
                  ))}
                  {filteredInvoices.length === 0 && (
                    <tr>
                      <td colSpan={7} className="px-6 py-10 text-center text-sm text-slate-400">
                        No invoices match your current filter.
                      </td>
                    </tr>
                  )}
                </tbody>
              </table>
            </div>
          </div>
        </>
      )}

      {showCreateModal && (
        <CreateInvoiceModal
          clients={clients}
          onClose={() => setShowCreateModal(false)}
          onCreated={async (created) => {
            setShowCreateModal(false);
            setToast(`Invoice ${created.invoiceNumber} issued to ${created.clientCompany}.`);
            await loadData();
            window.setTimeout(() => setToast(null), 5000);
          }}
        />
      )}
    </AppShell>
  );
}

export default function AdminDashboardPage() {
  return (
    <RouteGuard allowedRoles={['admin']}>
      <AdminDashboardContent />
    </RouteGuard>
  );
}
