import { CheckCircle2, Clock, Ban } from 'lucide-react';
import type { InvoiceStatus } from '@/lib/types';

export function StatusBadge({ status }: { status: InvoiceStatus }) {
  if (status === 'Paid') {
    return (
      <span className="inline-flex items-center gap-1.5 rounded-full border border-emerald-200 bg-emerald-50 px-2.5 py-0.5 text-xs font-semibold text-emerald-700">
        <CheckCircle2 className="h-3.5 w-3.5" />
        Paid
      </span>
    );
  }
  if (status === 'Void') {
    return (
      <span className="inline-flex items-center gap-1.5 rounded-full border border-slate-200 bg-slate-100 px-2.5 py-0.5 text-xs font-semibold text-slate-600">
        <Ban className="h-3.5 w-3.5" />
        Void
      </span>
    );
  }
  return (
    <span className="inline-flex items-center gap-1.5 rounded-full border border-amber-200 bg-amber-50 px-2.5 py-0.5 text-xs font-semibold text-amber-800">
      <Clock className="h-3.5 w-3.5" />
      Unpaid
    </span>
  );
}
