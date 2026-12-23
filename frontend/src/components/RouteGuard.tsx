'use client';

import { useEffect } from 'react';
import { useRouter } from 'next/navigation';
import { ShieldCheck } from 'lucide-react';
import { useAuth } from './AuthContext';
import type { UserRole } from '@/lib/types';

interface RouteGuardProps {
  allowedRoles?: UserRole[];
  children: React.ReactNode;
}

/**
 * Strict Client-Side RBAC Route Guard.
 * - Unauthenticated users are redirected to `/login`.
 * - Authenticated users whose role is not in `allowedRoles` are INSTANTLY kicked to `/403`.
 * Note: The backend API enforces the exact same RBAC independently (Zero-Trust).
 */
export function RouteGuard({ allowedRoles, children }: RouteGuardProps) {
  const { user, loading } = useAuth();
  const router = useRouter();

  useEffect(() => {
    if (loading) return;
    if (!user) {
      router.replace('/login');
      return;
    }
    if (allowedRoles && !allowedRoles.includes(user.role)) {
      router.replace('/403');
    }
  }, [user, loading, allowedRoles, router]);

  if (loading || !user || (allowedRoles && !allowedRoles.includes(user.role))) {
    return (
      <div className="flex min-h-screen items-center justify-center bg-canvas px-4">
        <div className="flex flex-col items-center gap-3 text-center">
          <div className="flex h-12 w-12 items-center justify-center rounded-xl bg-navy text-white shadow-elevated">
            <ShieldCheck className="h-6 w-6 animate-pulse text-brass-light" />
          </div>
          <p className="text-sm font-medium text-slate-700">Verifying security clearance…</p>
          <p className="text-xs text-slate-400">VaultPay Zero-Trust Session Guard</p>
        </div>
      </div>
    );
  }

  return <>{children}</>;
}
