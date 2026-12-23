'use client';

import Link from 'next/link';
import { ShieldAlert, ArrowLeft, Lock } from 'lucide-react';
import { useAuth } from '@/components/AuthContext';
import { BrandLogo } from '@/components/BrandLogo';

export default function ForbiddenPage() {
  const { user } = useAuth();
  const safeHref = user?.role === 'admin' ? '/admin/dashboard' : user ? '/portal' : '/login';

  return (
    <div className="flex min-h-screen flex-col items-center justify-center bg-canvas px-4 py-12">
      <div className="mb-8">
        <BrandLogo />
      </div>

      <div className="vp-card w-full max-w-lg overflow-hidden">
        <div className="h-1.5 bg-red-600" />
        <div className="p-8 text-center">
          <div className="mx-auto mb-5 flex h-14 w-14 items-center justify-center rounded-2xl border border-red-200 bg-red-50 text-red-600">
            <ShieldAlert className="h-7 w-7" />
          </div>

          <div className="mb-2 inline-flex items-center gap-1.5 rounded-full bg-red-50 px-3 py-1 font-mono text-xs font-bold text-red-700">
            <Lock className="h-3 w-3" />
            HTTP 403 — UNAUTHORIZED
          </div>

          <h1 className="mt-2 text-2xl font-bold tracking-tight text-slate-900">
            Access Denied by RBAC Policy
          </h1>
          <p className="mt-3 text-sm leading-relaxed text-slate-600">
            You do not have permission to view this page or financial record. VaultPay enforces
            strict Role-Based Access Control and zero-trust object ownership verification on both
            the portal and API layer.
          </p>

          {user && (
            <div className="mt-5 rounded-lg border border-slate-200 bg-slate-50 px-4 py-3 text-xs text-slate-600">
              Signed in as <span className="font-semibold text-slate-900">{user.email}</span> (Role:{' '}
              <span className="font-mono font-bold uppercase text-navy">{user.role}</span>). This
              security boundary event may be logged for audit review.
            </div>
          )}

          <div className="mt-6 flex flex-col justify-center gap-3 sm:flex-row">
            <Link href={safeHref} className="vp-btn-primary">
              <ArrowLeft className="h-4 w-4" />
              Return to Authorized Portal
            </Link>
          </div>
        </div>
      </div>
    </div>
  );
}
