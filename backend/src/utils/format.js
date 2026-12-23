export function formatCurrency(cents, currency = 'usd') {
  const amount = Number(cents || 0) / 100;
  return new Intl.NumberFormat('en-US', {
    style: 'currency',
    currency: (currency || 'usd').toUpperCase(),
    minimumFractionDigits: 2,
    maximumFractionDigits: 2,
  }).format(amount);
}

export function formatDate(isoString) {
  if (!isoString) return '—';
  const date = new Date(isoString);
  if (Number.isNaN(date.getTime())) return isoString;
  return date.toLocaleDateString('en-US', {
    year: 'numeric',
    month: 'short',
    day: 'numeric',
  });
}

export function safeParseJson(str, fallback) {
  if (typeof str !== 'string') return fallback;
  try {
    return JSON.parse(str);
  } catch {
    return fallback;
  }
}

export function serializeInvoice(row) {
  if (!row) return null;
  const lineItems = safeParseJson(row.line_items_json, []);
  return {
    id: Number(row.id),
    invoiceNumber: row.invoice_number,
    clientId: Number(row.client_id),
    clientName: row.client_name || undefined,
    clientCompany: row.client_company || undefined,
    clientEmail: row.client_email || undefined,
    clientAddress: row.client_address || undefined,
    title: row.title,
    description: row.description || '',
    lineItems,
    subtotalCents: Number(row.subtotal_cents),
    taxCents: Number(row.tax_cents || 0),
    amountCents: Number(row.amount_cents),
    currency: row.currency || 'usd',
    status: row.status,
    issuedDate: row.issued_date,
    dueDate: row.due_date,
    paidAt: row.paid_at || null,
    stripeSessionId: row.stripe_session_id || null,
    stripePaymentIntentId: row.stripe_payment_intent_id || null,
    hasReceiptPdf: Boolean(row.receipt_pdf_path),
    receiptSha256: row.receipt_sha256 || null,
    notes: row.notes || '',
    createdAt: row.created_at,
    updatedAt: row.updated_at,
  };
}
