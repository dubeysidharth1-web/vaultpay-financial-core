export type UserRole = 'admin' | 'client';

export interface User {
  id: number;
  email: string;
  name: string;
  companyName: string;
  title?: string;
  role: UserRole;
  address?: string;
}

export interface LineItem {
  description: string;
  quantity: number;
  unitPriceCents: number;
  amountCents: number;
}

export type InvoiceStatus = 'Unpaid' | 'Paid' | 'Void';

export interface Invoice {
  id: number;
  invoiceNumber: string;
  clientId: number;
  clientName?: string;
  clientCompany?: string;
  clientEmail?: string;
  clientAddress?: string;
  title: string;
  description: string;
  lineItems: LineItem[];
  subtotalCents: number;
  taxCents: number;
  amountCents: number;
  currency: string;
  status: InvoiceStatus;
  issuedDate: string;
  dueDate: string;
  paidAt: string | null;
  stripeSessionId: string | null;
  stripePaymentIntentId: string | null;
  hasReceiptPdf: boolean;
  receiptSha256: string | null;
  notes: string;
  createdAt: string;
  updatedAt: string;
}

export interface InvoiceSummary {
  totalPaidCents: number;
  totalOutstandingCents: number;
  paidCount: number;
  unpaidCount: number;
}

export interface ClientSummary {
  id: number;
  email: string;
  name: string;
  companyName: string;
  title: string;
  address: string;
  createdAt: string;
  invoiceCount: number;
  totalPaidCents: number;
  totalOutstandingCents: number;
}

export interface AdminDashboardResponse {
  metrics: {
    totalRevenueCents: number;
    outstandingCents: number;
    paidCount: number;
    unpaidCount: number;
    voidCount: number;
    totalInvoices: number;
    activeClients: number;
    blockedSecurityEvents: number;
    avgDaysToPay: number;
  };
  revenueByMonth: Array<{
    month: string;
    collectedDollars: number;
    outstandingDollars: number;
  }>;
  recentInvoices: Invoice[];
}

export interface AuditLogItem {
  id: number;
  actorEmail: string;
  actorRole: string;
  action: string;
  resourceType: string | null;
  resourceId: string | null;
  statusCode: number;
  ipAddress: string;
  metadata: Record<string, unknown>;
  createdAt: string;
}

export interface WebhookEventItem {
  id: number;
  stripeEventId: string;
  eventType: string;
  invoiceId: number | null;
  invoiceNumber: string | null;
  status: string;
  errorMessage: string | null;
  processedAt: string;
}

export interface EmailLogItem {
  id: number;
  invoiceId: number | null;
  invoiceNumber: string | null;
  recipientEmail: string;
  subject: string;
  transportMode: string;
  status: string;
  messageId: string | null;
  errorMessage: string | null;
  createdAt: string;
}
