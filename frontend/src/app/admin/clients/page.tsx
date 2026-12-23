'use client';

import { useCallback, useEffect, useState } from 'react';
import { Building2, Mail, Plus, X, Loader2 } from 'lucide-react';
import { AppShell } from '@/components/AppShell';
import { RouteGuard } from '@/components/RouteGuard';
import { apiRequest } from '@/lib/api';
import { formatCurrency } from '@/lib/format';
import type { ClientSummary } from '@/lib/types';

function AdminClientsContent() {
  const [clients, setClients] = useState<ClientSummary[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [showAdd, setShowAdd] = useState(false);

  const [name, setName] = useState('');
  const [companyName, setCompanyName] = useState('');
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [title, setTitle] = useState('VP of Finance');
  const [address, setAddress] = useState('');
  const [submitting, setSubmitting] = useState(false);

  const loadClients = useCallback(async () => {
    try {
      const res = await apiRequest<{ clients: ClientSummary[] }>('/api/admin/clients');
      setClients(res.clients);
      setError(null);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to load clients.');
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    loadClients();
  }, [loadClients]);

  async function handleOnboard(e: React.FormEvent) {
    e.preventDefault();
    setSubmitting(true);
    setError(null);
    try {
      await apiRequest('/api/admin/clients', {
        method: 'POST',
        body: { name, companyName, email, password, title, address },
      });
      setShowAdd(false);
      setName('');
      setCompanyName('');
      setEmail('');
      setPassword('');
      setAddress('');
      await loadClients();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to onboard client.');
    } finally {
      setSubmitting(false);
    }
  }

  return (
    <AppShell>
      <div className="flex flex-col justify-between gap-4 sm:flex-row sm:items-end">
        <div>
          <h1 className="text-2xl font-bold tracking-tight text-slate-900">Client Roster</h1>
          <p className="mt-1 text-sm text-slate-500">
            Authorized corporate accounts isolated by strict IDOR ownership rules.
          </p>
        </div>
        <button onClick={() => setShowAdd(true)} className="vp-btn-primary shrink-0">
          <Plus className="h-4 w-4" />
          Onboard Client
        </button>
      </div>

      {error && (
        <div className="mt-4 rounded-lg border border-red-200 bg-red-50 px-4 py-2.5 text-sm text-red-700">
          {error}
        </div>
      )}

      {loading ? (
        <div className="mt-12 flex items-center justify-center gap-2 text-sm text-slate-500">
          <Loader2 className="h-5 w-5 animate-spin text-navy" />
          Loading client roster…
        </div>
      ) : (
        <div className="mt-6 grid grid-cols-1 gap-5 md:grid-cols-2">
          {clients.map((client) => (
            <div key={client.id} className="vp-card p-6">
              <div className="flex items-start justify-between gap-4">
                <div className="flex items-center gap-3">
                  <div className="flex h-10 w-10 items-center justify-center rounded-xl bg-navy/5 text-navy">
                    <Building2 className="h-5 w-5" />
                  </div>
                  <div>
                    <h2 className="text-base font-bold text-slate-900">{client.companyName}</h2>
                    <p className="text-xs text-slate-500">
                      {client.name} • {client.title}
                    </p>
                  </div>
                </div>
                <span className="rounded-md bg-slate-100 px-2 py-1 font-mono text-[11px] font-semibold text-slate-600">
                  ID #{client.id}
                </span>
              </div>

              <div className="mt-4 flex items-center gap-2 text-xs text-slate-600">
                <Mail className="h-3.5 w-3.5 text-slate-400" />
                {client.email}
              </div>
              {client.address && (
                <p className="mt-1 text-xs text-slate-400">{client.address}</p>
              )}

              <div className="mt-5 grid grid-cols-3 gap-3 border-t border-slate-100 pt-4 text-xs">
                <div>
                  <div className="text-slate-400">Invoices</div>
                  <div className="mt-0.5 font-mono text-sm font-bold text-slate-900">
                    {client.invoiceCount}
                  </div>
                </div>
                <div>
                  <div className="text-slate-400">Collected</div>
                  <div className="mt-0.5 font-mono text-sm font-bold text-emerald-700">
                    {formatCurrency(client.totalPaidCents)}
                  </div>
                </div>
                <div>
                  <div className="text-slate-400">Outstanding</div>
                  <div className="mt-0.5 font-mono text-sm font-bold text-amber-700">
                    {formatCurrency(client.totalOutstandingCents)}
                  </div>
                </div>
              </div>
            </div>
          ))}
        </div>
      )}

      {showAdd && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/50 p-4 backdrop-blur-sm">
          <div className="w-full max-w-md overflow-hidden rounded-2xl border border-slate-200 bg-white shadow-elevated">
            <div className="flex items-center justify-between bg-navy px-6 py-4 text-white">
              <h2 className="text-base font-bold">Onboard New B2B Client</h2>
              <button onClick={() => setShowAdd(false)} className="text-slate-300 hover:text-white">
                <X className="h-5 w-5" />
              </button>
            </div>
            <form onSubmit={handleOnboard} className="space-y-3.5 p-6">
              <div>
                <label className="mb-1 block text-xs font-semibold uppercase tracking-wider text-slate-600">
                  Company Name
                </label>
                <input className="vp-input" value={companyName} onChange={(e) => setCompanyName(e.target.value)} required />
              </div>
              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="mb-1 block text-xs font-semibold uppercase tracking-wider text-slate-600">
                    Contact Name
                  </label>
                  <input className="vp-input" value={name} onChange={(e) => setName(e.target.value)} required />
                </div>
                <div>
                  <label className="mb-1 block text-xs font-semibold uppercase tracking-wider text-slate-600">
                    Title
                  </label>
                  <input className="vp-input" value={title} onChange={(e) => setTitle(e.target.value)} />
                </div>
              </div>
              <div>
                <label className="mb-1 block text-xs font-semibold uppercase tracking-wider text-slate-600">
                  Billing Email
                </label>
                <input type="email" className="vp-input" value={email} onChange={(e) => setEmail(e.target.value)} required />
              </div>
              <div>
                <label className="mb-1 block text-xs font-semibold uppercase tracking-wider text-slate-600">
                  Temporary Password (min 10 chars)
                </label>
                <input type="password" minLength={10} className="vp-input" value={password} onChange={(e) => setPassword(e.target.value)} required />
              </div>
              <div>
                <label className="mb-1 block text-xs font-semibold uppercase tracking-wider text-slate-600">
                  Corporate Address
                </label>
                <input className="vp-input" value={address} onChange={(e) => setAddress(e.target.value)} />
              </div>
              <div className="flex justify-end gap-2 pt-3">
                <button type="button" onClick={() => setShowAdd(false)} className="vp-btn-secondary">
                  Cancel
                </button>
                <button type="submit" disabled={submitting} className="vp-btn-primary">
                  {submitting && <Loader2 className="h-4 w-4 animate-spin" />}
                  Create Client
                </button>
              </div>
            </form>
          </div>
        </div>
      )}
    </AppShell>
  );
}

export default function AdminClientsPage() {
  return (
    <RouteGuard allowedRoles={['admin']}>
      <AdminClientsContent />
    </RouteGuard>
  );
}
