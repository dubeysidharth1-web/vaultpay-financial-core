'use client';

import { useState } from 'react';
import { Plus, Trash2, X, Loader2 } from 'lucide-react';
import { apiRequest } from '@/lib/api';
import { formatCurrency } from '@/lib/format';
import type { ClientSummary, Invoice } from '@/lib/types';

interface CreateInvoiceModalProps {
  clients: ClientSummary[];
  onClose: () => void;
  onCreated: (invoice: Invoice) => void;
}

interface DraftItem {
  description: string;
  quantity: string;
  unitPriceDollars: string;
}

export function CreateInvoiceModal({ clients, onClose, onCreated }: CreateInvoiceModalProps) {
  const defaultDue = new Date(Date.now() + 14 * 86400 * 1000).toISOString().slice(0, 10);

  const [clientId, setClientId] = useState<string>(clients[0] ? String(clients[0].id) : '');
  const [title, setTitle] = useState('');
  const [description, setDescription] = useState('');
  const [dueDate, setDueDate] = useState(defaultDue);
  const [taxRatePercent, setTaxRatePercent] = useState('0');
  const [notes, setNotes] = useState('Pay instantly via Stripe Checkout using a corporate credit card.');
  const [items, setItems] = useState<DraftItem[]>([
    { description: '', quantity: '1', unitPriceDollars: '' },
  ]);
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const subtotalCents = items.reduce((sum, item) => {
    const qty = Number(item.quantity) || 0;
    const price = Number(item.unitPriceDollars) || 0;
    return sum + Math.round(qty * Math.round(price * 100));
  }, 0);
  const taxCents = Math.round(subtotalCents * ((Number(taxRatePercent) || 0) / 100));
  const totalCents = subtotalCents + taxCents;

  function updateItem(idx: number, field: keyof DraftItem, value: string) {
    setItems((prev) => prev.map((it, i) => (i === idx ? { ...it, [field]: value } : it)));
  }

  function addItem() {
    setItems((prev) => [...prev, { description: '', quantity: '1', unitPriceDollars: '' }]);
  }

  function removeItem(idx: number) {
    setItems((prev) => (prev.length > 1 ? prev.filter((_, i) => i !== idx) : prev));
  }

  async function handleSubmit(e: React.FormEvent) {
    e.preventDefault();
    setError(null);

    if (!clientId) return setError('Please select a client account.');
    if (!title.trim()) return setError('Please provide an engagement title.');

    const normalizedItems = items.map((it) => ({
      description: it.description.trim(),
      quantity: Number(it.quantity),
      unitPriceDollars: Number(it.unitPriceDollars),
    }));

    if (
      normalizedItems.some(
        (it) => !it.description || !Number.isFinite(it.quantity) || it.quantity <= 0 || !Number.isFinite(it.unitPriceDollars) || it.unitPriceDollars <= 0
      )
    ) {
      return setError('Every line item needs a description, quantity > 0, and unit price > $0.');
    }

    setSubmitting(true);
    try {
      const res = await apiRequest<{ invoice: Invoice }>('/api/invoices', {
        method: 'POST',
        body: {
          clientId: Number(clientId),
          title: title.trim(),
          description: description.trim(),
          dueDate,
          taxRatePercent: Number(taxRatePercent) || 0,
          notes: notes.trim(),
          lineItems: normalizedItems,
        },
      });
      onCreated(res.invoice);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to create invoice.');
    } finally {
      setSubmitting(false);
    }
  }

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/50 p-4 backdrop-blur-sm">
      <div className="flex max-h-[92vh] w-full max-w-2xl flex-col overflow-hidden rounded-2xl border border-slate-200 bg-white shadow-elevated">
        <div className="flex items-center justify-between border-b border-slate-200 bg-navy px-6 py-4 text-white">
          <div>
            <h2 className="text-base font-bold">Issue New Client Invoice</h2>
            <p className="text-xs text-slate-300">
              Totals are computed server-side and locked in an Unpaid state until Stripe webhook confirmation.
            </p>
          </div>
          <button
            onClick={onClose}
            className="rounded-lg p-1.5 text-slate-300 transition hover:bg-white/10 hover:text-white"
            aria-label="Close modal"
          >
            <X className="h-5 w-5" />
          </button>
        </div>

        <form onSubmit={handleSubmit} className="overflow-y-auto px-6 py-5 space-y-5">
          {error && (
            <div className="rounded-lg border border-red-200 bg-red-50 px-4 py-2.5 text-sm text-red-700">
              {error}
            </div>
          )}

          <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
            <div>
              <label className="mb-1.5 block text-xs font-semibold uppercase tracking-wider text-slate-600">
                Bill To Client
              </label>
              <select
                value={clientId}
                onChange={(e) => setClientId(e.target.value)}
                className="vp-input"
                required
              >
                {clients.map((c) => (
                  <option key={c.id} value={c.id}>
                    {c.companyName} ({c.email})
                  </option>
                ))}
              </select>
            </div>
            <div>
              <label className="mb-1.5 block text-xs font-semibold uppercase tracking-wider text-slate-600">
                Due Date
              </label>
              <input
                type="date"
                value={dueDate}
                onChange={(e) => setDueDate(e.target.value)}
                className="vp-input"
                required
              />
            </div>
          </div>

          <div>
            <label className="mb-1.5 block text-xs font-semibold uppercase tracking-wider text-slate-600">
              Engagement / Contract Title
            </label>
            <input
              type="text"
              placeholder="e.g., Q1 2027 Strategic Finance Retainer"
              value={title}
              onChange={(e) => setTitle(e.target.value)}
              className="vp-input"
              required
            />
          </div>

          <div>
            <label className="mb-1.5 block text-xs font-semibold uppercase tracking-wider text-slate-600">
              Scope Summary (Optional)
            </label>
            <textarea
              rows={2}
              placeholder="Brief overview of consulting deliverables…"
              value={description}
              onChange={(e) => setDescription(e.target.value)}
              className="vp-input resize-none"
            />
          </div>

          <div>
            <div className="mb-2 flex items-center justify-between">
              <label className="text-xs font-semibold uppercase tracking-wider text-slate-600">
                Line Items
              </label>
              <button
                type="button"
                onClick={addItem}
                className="inline-flex items-center gap-1 text-xs font-semibold text-navy hover:underline"
              >
                <Plus className="h-3.5 w-3.5" /> Add Row
              </button>
            </div>
            <div className="space-y-2.5">
              {items.map((item, idx) => (
                <div key={idx} className="grid grid-cols-12 items-center gap-2">
                  <input
                    type="text"
                    placeholder="Service description"
                    value={item.description}
                    onChange={(e) => updateItem(idx, 'description', e.target.value)}
                    className="vp-input col-span-6"
                    required
                  />
                  <input
                    type="number"
                    min="0.5"
                    step="0.5"
                    placeholder="Qty"
                    value={item.quantity}
                    onChange={(e) => updateItem(idx, 'quantity', e.target.value)}
                    className="vp-input col-span-2 text-right font-mono"
                    required
                  />
                  <input
                    type="number"
                    min="1"
                    step="0.01"
                    placeholder="Rate ($)"
                    value={item.unitPriceDollars}
                    onChange={(e) => updateItem(idx, 'unitPriceDollars', e.target.value)}
                    className="vp-input col-span-3 text-right font-mono"
                    required
                  />
                  <button
                    type="button"
                    onClick={() => removeItem(idx)}
                    disabled={items.length === 1}
                    className="col-span-1 flex items-center justify-center rounded-lg p-2 text-slate-400 transition hover:bg-red-50 hover:text-red-600 disabled:opacity-30"
                    aria-label="Remove row"
                  >
                    <Trash2 className="h-4 w-4" />
                  </button>
                </div>
              ))}
            </div>
          </div>

          <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
            <div>
              <label className="mb-1.5 block text-xs font-semibold uppercase tracking-wider text-slate-600">
                Tax Rate (%)
              </label>
              <input
                type="number"
                min="0"
                max="30"
                step="0.1"
                value={taxRatePercent}
                onChange={(e) => setTaxRatePercent(e.target.value)}
                className="vp-input font-mono"
              />
            </div>
            <div className="rounded-xl border border-slate-200 bg-slate-50 px-4 py-3 text-sm">
              <div className="flex justify-between text-slate-600">
                <span>Subtotal</span>
                <span className="font-mono tabular-nums">{formatCurrency(subtotalCents)}</span>
              </div>
              <div className="flex justify-between text-slate-600">
                <span>Tax</span>
                <span className="font-mono tabular-nums">{formatCurrency(taxCents)}</span>
              </div>
              <div className="mt-1.5 flex justify-between border-t border-slate-200 pt-1.5 font-bold text-navy">
                <span>Invoice Total</span>
                <span className="font-mono tabular-nums">{formatCurrency(totalCents)}</span>
              </div>
            </div>
          </div>

          <div>
            <label className="mb-1.5 block text-xs font-semibold uppercase tracking-wider text-slate-600">
              Notes & Payment Instructions
            </label>
            <input
              type="text"
              value={notes}
              onChange={(e) => setNotes(e.target.value)}
              className="vp-input"
            />
          </div>

          <div className="flex items-center justify-end gap-3 border-t border-slate-100 pt-4">
            <button type="button" onClick={onClose} className="vp-btn-secondary">
              Cancel
            </button>
            <button type="submit" disabled={submitting} className="vp-btn-primary">
              {submitting && <Loader2 className="h-4 w-4 animate-spin" />}
              {submitting ? 'Issuing Invoice…' : 'Issue Invoice'}
            </button>
          </div>
        </form>
      </div>
    </div>
  );
}
