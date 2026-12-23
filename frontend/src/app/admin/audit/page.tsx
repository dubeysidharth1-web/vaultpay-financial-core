'use client';

import { useCallback, useEffect, useState } from 'react';
import { RefreshCw, ShieldAlert, Webhook, MailCheck, Loader2 } from 'lucide-react';
import { AppShell } from '@/components/AppShell';
import { RouteGuard } from '@/components/RouteGuard';
import { apiRequest } from '@/lib/api';
import { formatDateTime } from '@/lib/format';
import type { AuditLogItem, EmailLogItem, WebhookEventItem } from '@/lib/types';

function badgeStyle(statusCode: number, action: string) {
  if (statusCode === 403 || action.includes('INVALID') || action.includes('MISMATCH') || action.includes('BLOCKED')) {
    return 'bg-red-50 text-red-700 border-red-200';
  }
  if (action.includes('VERIFIED') || action.includes('SENT') || action.includes('GENERATED')) {
    return 'bg-emerald-50 text-emerald-700 border-emerald-200';
  }
  return 'bg-slate-100 text-slate-700 border-slate-200';
}

function AdminAuditContent() {
  const [auditLogs, setAuditLogs] = useState<AuditLogItem[]>([]);
  const [webhookEvents, setWebhookEvents] = useState<WebhookEventItem[]>([]);
  const [emailLogs, setEmailLogs] = useState<EmailLogItem[]>([]);
  const [tab, setTab] = useState<'security' | 'webhooks' | 'emails'>('security');
  const [loading, setLoading] = useState(true);

  const loadLogs = useCallback(async () => {
    setLoading(true);
    try {
      const data = await apiRequest<{
        auditLogs: AuditLogItem[];
        webhookEvents: WebhookEventItem[];
        emailLogs: EmailLogItem[];
      }>('/api/admin/audit-logs?limit=100');
      setAuditLogs(data.auditLogs);
      setWebhookEvents(data.webhookEvents);
      setEmailLogs(data.emailLogs);
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    loadLogs();
  }, [loadLogs]);

  return (
    <AppShell>
      <div className="flex flex-col justify-between gap-4 sm:flex-row sm:items-end">
        <div>
          <h1 className="text-2xl font-bold tracking-tight text-slate-900">
            Security Audit & Webhook Telemetry
          </h1>
          <p className="mt-1 text-sm text-slate-500">
            Immutable log of blocked IDOR probes, RBAC denials, signed Stripe events, and receipt dispatches.
          </p>
        </div>
        <button onClick={loadLogs} className="vp-btn-secondary shrink-0">
          <RefreshCw className={`h-4 w-4 ${loading ? 'animate-spin' : ''}`} />
          Refresh Logs
        </button>
      </div>

      {/* Tabs */}
      <div className="mt-6 flex flex-wrap gap-2">
        <button
          onClick={() => setTab('security')}
          className={`inline-flex items-center gap-2 rounded-lg px-4 py-2 text-xs font-semibold transition ${
            tab === 'security' ? 'bg-navy text-white' : 'border border-slate-200 bg-white text-slate-700 hover:bg-slate-50'
          }`}
        >
          <ShieldAlert className="h-4 w-4" />
          Security Audit ({auditLogs.length})
        </button>
        <button
          onClick={() => setTab('webhooks')}
          className={`inline-flex items-center gap-2 rounded-lg px-4 py-2 text-xs font-semibold transition ${
            tab === 'webhooks' ? 'bg-navy text-white' : 'border border-slate-200 bg-white text-slate-700 hover:bg-slate-50'
          }`}
        >
          <Webhook className="h-4 w-4" />
          Stripe Webhooks ({webhookEvents.length})
        </button>
        <button
          onClick={() => setTab('emails')}
          className={`inline-flex items-center gap-2 rounded-lg px-4 py-2 text-xs font-semibold transition ${
            tab === 'emails' ? 'bg-navy text-white' : 'border border-slate-200 bg-white text-slate-700 hover:bg-slate-50'
          }`}
        >
          <MailCheck className="h-4 w-4" />
          Receipt Emails ({emailLogs.length})
        </button>
      </div>

      <div className="vp-card mt-4 overflow-hidden">
        {loading ? (
          <div className="flex items-center justify-center gap-2 py-14 text-sm text-slate-500">
            <Loader2 className="h-5 w-5 animate-spin text-navy" /> Loading telemetry…
          </div>
        ) : tab === 'security' ? (
          <div className="overflow-x-auto">
            <table className="w-full text-left text-xs">
              <thead className="bg-slate-50 text-[11px] font-semibold uppercase tracking-wider text-slate-500">
                <tr>
                  <th className="px-5 py-3">Timestamp</th>
                  <th className="px-4 py-3">Event</th>
                  <th className="px-4 py-3">Actor</th>
                  <th className="px-4 py-3">Resource</th>
                  <th className="px-4 py-3">HTTP</th>
                  <th className="px-5 py-3">IP</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {auditLogs.map((log) => (
                  <tr key={log.id} className="hover:bg-slate-50/70">
                    <td className="whitespace-nowrap px-5 py-3 text-slate-500">
                      {formatDateTime(log.createdAt)}
                    </td>
                    <td className="whitespace-nowrap px-4 py-3">
                      <span
                        className={`inline-flex rounded border px-2 py-0.5 font-mono text-[10px] font-bold ${badgeStyle(
                          log.statusCode,
                          log.action
                        )}`}
                      >
                        {log.action}
                      </span>
                    </td>
                    <td className="px-4 py-3">
                      <div className="font-medium text-slate-800">{log.actorEmail}</div>
                      <div className="text-[10px] uppercase text-slate-400">{log.actorRole}</div>
                    </td>
                    <td className="px-4 py-3 font-mono text-slate-600">
                      {log.resourceType}:{log.resourceId}
                    </td>
                    <td className="px-4 py-3 font-mono font-semibold text-slate-800">
                      {log.statusCode}
                    </td>
                    <td className="whitespace-nowrap px-5 py-3 font-mono text-slate-500">
                      {log.ipAddress}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        ) : tab === 'webhooks' ? (
          <div className="overflow-x-auto">
            <table className="w-full text-left text-xs">
              <thead className="bg-slate-50 text-[11px] font-semibold uppercase tracking-wider text-slate-500">
                <tr>
                  <th className="px-5 py-3">Processed At</th>
                  <th className="px-4 py-3">Stripe Event ID</th>
                  <th className="px-4 py-3">Type</th>
                  <th className="px-4 py-3">Invoice</th>
                  <th className="px-5 py-3">Status</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {webhookEvents.map((ev) => (
                  <tr key={ev.id} className="hover:bg-slate-50/70">
                    <td className="whitespace-nowrap px-5 py-3 text-slate-500">
                      {formatDateTime(ev.processedAt)}
                    </td>
                    <td className="px-4 py-3 font-mono text-slate-800">{ev.stripeEventId}</td>
                    <td className="px-4 py-3 font-mono text-slate-600">{ev.eventType}</td>
                    <td className="px-4 py-3 font-mono text-navy">{ev.invoiceNumber || '—'}</td>
                    <td className="px-5 py-3">
                      <span
                        className={`rounded-full px-2.5 py-0.5 text-[10px] font-bold uppercase ${
                          ev.status === 'processed'
                            ? 'bg-emerald-50 text-emerald-700'
                            : ev.status.includes('mismatch')
                            ? 'bg-red-50 text-red-700'
                            : 'bg-slate-100 text-slate-600'
                        }`}
                      >
                        {ev.status}
                      </span>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-left text-xs">
              <thead className="bg-slate-50 text-[11px] font-semibold uppercase tracking-wider text-slate-500">
                <tr>
                  <th className="px-5 py-3">Sent At</th>
                  <th className="px-4 py-3">Recipient</th>
                  <th className="px-4 py-3">Subject</th>
                  <th className="px-4 py-3">Transport</th>
                  <th className="px-5 py-3">Status</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {emailLogs.map((em) => (
                  <tr key={em.id} className="hover:bg-slate-50/70">
                    <td className="whitespace-nowrap px-5 py-3 text-slate-500">
                      {formatDateTime(em.createdAt)}
                    </td>
                    <td className="px-4 py-3 font-medium text-slate-800">{em.recipientEmail}</td>
                    <td className="max-w-sm truncate px-4 py-3 text-slate-600">{em.subject}</td>
                    <td className="px-4 py-3 font-mono text-slate-500">{em.transportMode}</td>
                    <td className="px-5 py-3">
                      <span
                        className={`rounded-full px-2.5 py-0.5 text-[10px] font-bold uppercase ${
                          em.status === 'sent'
                            ? 'bg-emerald-50 text-emerald-700'
                            : 'bg-red-50 text-red-700'
                        }`}
                      >
                        {em.status}
                      </span>
                    </td>
                  </tr>
                ))}
                {emailLogs.length === 0 && (
                  <tr>
                    <td colSpan={5} className="px-6 py-10 text-center text-slate-400">
                      No automated receipt emails dispatched yet. Complete a Stripe webhook payment to trigger PDF + Nodemailer delivery.
                    </td>
                  </tr>
                )}
              </tbody>
            </table>
          </div>
        )}
      </div>
    </AppShell>
  );
}

export default function AdminAuditPage() {
  return (
    <RouteGuard allowedRoles={['admin']}>
      <AdminAuditContent />
    </RouteGuard>
  );
}
