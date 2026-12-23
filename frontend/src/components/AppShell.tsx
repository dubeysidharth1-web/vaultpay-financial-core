'use client';

import Link from 'next/link';
import { usePathname, useRouter } from 'next/navigation';
import {
  LayoutDashboard,
  Users,
  ShieldAlert,
  FileText,
  LogOut,
  Lock,
} from 'lucide-react';
import { useAuth } from './AuthContext';
import { BrandLogo } from './BrandLogo';

interface AppShellProps {
  children: React.ReactNode;
}

export function AppShell({ children }: AppShellProps) {
  const { user, logout } = useAuth();
  const pathname = usePathname();
  const router = useRouter();

  const isAdmin = user?.role === 'admin';

  const navItems = isAdmin
    ? [
        { href: '/admin/dashboard', label: 'Master Dashboard', icon: LayoutDashboard },
        { href: '/admin/clients', label: 'Client Roster', icon: Users },
        { href: '/admin/audit', label: 'Security & Webhooks', icon: ShieldAlert },
      ]
    : [{ href: '/portal', label: 'Billing Portal', icon: FileText }];

  async function handleLogout() {
    await logout();
    router.push('/login');
  }

  return (
    <div className="flex min-h-screen bg-canvas">
      {/* Desktop sidebar */}
      <aside className="hidden w-64 shrink-0 flex-col bg-navy text-white lg:flex">
        <div className="flex h-16 items-center border-b border-white/10 px-6">
          <Link href={isAdmin ? '/admin/dashboard' : '/portal'}>
            <BrandLogo inverted />
          </Link>
        </div>

        <nav className="flex-1 space-y-1 px-3 py-5">
          <p className="px-3 pb-2 text-[10px] font-semibold uppercase tracking-[0.14em] text-slate-400">
            {isAdmin ? 'CFO Control Plane' : 'Client Vault'}
          </p>
          {navItems.map((item) => {
            const active = pathname === item.href || pathname.startsWith(`${item.href}/`);
            const Icon = item.icon;
            return (
              <Link
                key={item.href}
                href={item.href}
                className={`flex items-center gap-3 rounded-lg px-3 py-2.5 text-sm font-medium transition ${
                  active
                    ? 'bg-white/12 text-white shadow-sm'
                    : 'text-slate-300 hover:bg-white/5 hover:text-white'
                }`}
              >
                <Icon className={`h-4 w-4 ${active ? 'text-brass-light' : 'text-slate-400'}`} />
                {item.label}
              </Link>
            );
          })}
        </nav>

        <div className="border-t border-white/10 p-4">
          <div className="mb-3 rounded-lg bg-white/5 px-3 py-2.5">
            <div className="flex items-center gap-1.5 text-[11px] font-semibold uppercase tracking-wider text-brass-light">
              <Lock className="h-3 w-3" />
              {isAdmin ? 'Admin RBAC Session' : 'Client RBAC Session'}
            </div>
            <p className="mt-1 truncate text-sm font-semibold text-white">{user?.name}</p>
            <p className="truncate text-xs text-slate-400">{user?.companyName}</p>
          </div>
          <button
            onClick={handleLogout}
            className="flex w-full items-center justify-center gap-2 rounded-lg border border-white/15 px-3 py-2 text-xs font-semibold text-slate-200 transition hover:bg-white/10 hover:text-white"
          >
            <LogOut className="h-3.5 w-3.5" />
            Sign Out Securely
          </button>
        </div>
      </aside>

      {/* Main content area */}
      <div className="flex min-w-0 flex-1 flex-col">
        {/* Top bar */}
        <header className="sticky top-0 z-20 flex h-16 items-center justify-between border-b border-slate-200 bg-white/95 px-4 backdrop-blur sm:px-8">
          <div className="flex items-center gap-4 lg:hidden">
            <BrandLogo compact />
            <div className="flex items-center gap-2">
              {navItems.map((item) => {
                const active = pathname === item.href;
                return (
                  <Link
                    key={item.href}
                    href={item.href}
                    className={`rounded-md px-2.5 py-1.5 text-xs font-semibold ${
                      active ? 'bg-navy text-white' : 'text-slate-600 hover:bg-slate-100'
                    }`}
                  >
                    {item.label}
                  </Link>
                );
              })}
            </div>
          </div>

          <div className="hidden items-center gap-2.5 lg:flex">
            <span className="inline-flex items-center gap-1.5 rounded-full border border-emerald-200 bg-emerald-50 px-2.5 py-1 text-[11px] font-semibold text-emerald-700">
              <span className="h-1.5 w-1.5 rounded-full bg-emerald-500" />
              Zero-Trust Active
            </span>
            <span className="text-xs text-slate-500">
              Nexus Corporate Services • New York, NY
            </span>
          </div>

          <div className="flex items-center gap-3">
            <span
              className={`rounded-md px-2.5 py-1 text-[11px] font-bold uppercase tracking-wider ${
                isAdmin
                  ? 'bg-navy text-brass-light'
                  : 'border border-slate-200 bg-slate-100 text-slate-700'
              }`}
            >
              {user?.role}
            </span>
            <span className="hidden text-xs font-medium text-slate-600 sm:inline">
              {user?.email}
            </span>
            <button
              onClick={handleLogout}
              className="rounded-lg border border-slate-200 p-2 text-slate-500 transition hover:bg-slate-100 hover:text-slate-800 lg:hidden"
              aria-label="Sign out"
            >
              <LogOut className="h-4 w-4" />
            </button>
          </div>
        </header>

        <main className="mx-auto w-full max-w-7xl flex-1 px-4 py-7 sm:px-8">{children}</main>
      </div>
    </div>
  );
}
