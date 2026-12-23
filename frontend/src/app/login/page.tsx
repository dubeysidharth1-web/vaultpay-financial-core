'use client';

import { useEffect, useState } from 'react';
import { useRouter } from 'next/navigation';
import {
  ShieldCheck,
  Lock,
  Loader2,
  KeyRound,
  FileCheck2,
  CreditCard,
  AlertCircle,
} from 'lucide-react';
import { useAuth } from '@/components/AuthContext';
import { BrandLogo } from '@/components/BrandLogo';

const DEMO_ACCOUNTS = [
  {
    label: 'CFO / Admin',
    name: 'Evelyn Croft',
    company: 'Nexus Corporate Services',
    email: 'evelyn.croft@nexuscorp.us',
    password: 'VaultPay#Admin2026!',
    badge: 'ADMIN',
  },
  {
    label: 'Client A',
    name: 'Marcus Vance',
    company: 'Meridian Holdings LLC',
    email: 'finance@meridianholdings.com',
    password: 'ClientA#Secure2026!',
    badge: 'CLIENT',
  },
  {
    label: 'Client B',
    name: 'Priya Nair',
    company: 'Apex Global Ventures',
    email: 'ap@apexglobal.io',
    password: 'ClientB#Secure2026!',
    badge: 'CLIENT',
  },
];

export default function LoginPage() {
  const { user, loading, login } = useAuth();
  const router = useRouter();

  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [showDemo, setShowDemo] = useState(true);

  useEffect(() => {
    if (!loading && user) {
      router.replace(user.role === 'admin' ? '/admin/dashboard' : '/portal');
    }
  }, [user, loading, router]);

  async function handleSubmit(e: React.FormEvent) {
    e.preventDefault();
    setError(null);
    setSubmitting(true);
    try {
      const authed = await login(email.trim(), password);
      router.push(authed.role === 'admin' ? '/admin/dashboard' : '/portal');
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to sign in.');
    } finally {
      setSubmitting(false);
    }
  }

  function applyDemo(acc: (typeof DEMO_ACCOUNTS)[number]) {
    setEmail(acc.email);
    setPassword(acc.password);
    setError(null);
  }

  return (
    <div className="grid min-h-screen grid-cols-1 lg:grid-cols-12">
      {/* Left executive brand panel */}
      <div className="relative hidden flex-col justify-between overflow-hidden bg-navy p-12 text-white lg:col-span-6 lg:flex xl:col-span-7">
        <div
          className="pointer-events-none absolute inset-0 opacity-[0.07]"
          style={{
            backgroundImage:
              'radial-gradient(circle at 1px 1px, #ffffff 1px, transparent 0)',
            backgroundSize: '28px 28px',
          }}
        />
        <div className="pointer-events-none absolute -right-28 -top-28 h-96 w-96 rounded-full bg-brass/15 blur-3xl" />

        <div className="relative z-10">
          <BrandLogo inverted />
        </div>

        <div className="relative z-10 max-w-xl">
          <div className="mb-5 inline-flex items-center gap-2 rounded-full border border-brass/30 bg-brass/10 px-3.5 py-1.5 text-xs font-semibold tracking-wide text-brass-light">
            <ShieldCheck className="h-3.5 w-3.5" />
            Zero-Trust B2B Treasury Portal
          </div>
          <h1 className="text-4xl font-bold leading-tight tracking-tight text-white xl:text-5xl">
            Fortress-grade invoicing and instant corporate settlement.
          </h1>
          <p className="mt-5 text-base leading-relaxed text-slate-300">
            Designed for Nexus Corporate Services to eliminate 45-day wire delays with strict
            role isolation, cryptographically verified Stripe webhooks, and automated PDF receipt
            vaults.
          </p>

          <div className="mt-10 grid grid-cols-3 gap-4 border-t border-white/10 pt-8">
            <div>
              <Lock className="mb-2 h-5 w-5 text-brass-light" />
              <div className="text-sm font-semibold text-white">IDOR-Immune</div>
              <div className="mt-0.5 text-xs text-slate-400">
                Server-verified JWT & ownership checks
              </div>
            </div>
            <div>
              <CreditCard className="mb-2 h-5 w-5 text-brass-light" />
              <div className="text-sm font-semibold text-white">Webhook Truth</div>
              <div className="mt-0.5 text-xs text-slate-400">
                HMAC-SHA256 Stripe signature validation
              </div>
            </div>
            <div>
              <FileCheck2 className="mb-2 h-5 w-5 text-brass-light" />
              <div className="text-sm font-semibold text-white">Auto PDF Vault</div>
              <div className="mt-0.5 text-xs text-slate-400">
                Stamped receipts emailed on payment
              </div>
            </div>
          </div>
        </div>

        <div className="relative z-10 flex items-center justify-between text-xs text-slate-400">
          <span>Nexus Corporate Services LLC • New York, NY</span>
          <span>TLS 1.3 • HS256 JWT • RBAC</span>
        </div>
      </div>

      {/* Right login form panel */}
      <div className="flex flex-col justify-center bg-white px-6 py-12 sm:px-12 lg:col-span-6 xl:col-span-5">
        <div className="mx-auto w-full max-w-md">
          <div className="mb-8 lg:hidden">
            <BrandLogo />
          </div>

          <h2 className="text-2xl font-bold tracking-tight text-slate-900">
            Sign in to VaultPay
          </h2>
          <p className="mt-1.5 text-sm text-slate-500">
            Enter your authorized corporate credentials to access your billing portal.
          </p>

          <form onSubmit={handleSubmit} className="mt-7 space-y-4">
            {error && (
              <div className="flex items-start gap-2.5 rounded-lg border border-red-200 bg-red-50 px-3.5 py-2.5 text-sm text-red-700">
                <AlertCircle className="mt-0.5 h-4 w-4 shrink-0" />
                <span>{error}</span>
              </div>
            )}

            <div>
              <label
                htmlFor="email"
                className="mb-1.5 block text-xs font-semibold uppercase tracking-wider text-slate-600"
              >
                Work Email
              </label>
              <input
                id="email"
                type="email"
                autoComplete="email"
                placeholder="name@company.com"
                value={email}
                onChange={(e) => setEmail(e.target.value)}
                className="vp-input"
                required
              />
            </div>

            <div>
              <label
                htmlFor="password"
                className="mb-1.5 block text-xs font-semibold uppercase tracking-wider text-slate-600"
              >
                Password
              </label>
              <input
                id="password"
                type="password"
                autoComplete="current-password"
                placeholder="••••••••••••"
                value={password}
                onChange={(e) => setPassword(e.target.value)}
                className="vp-input"
                required
              />
            </div>

            <button type="submit" disabled={submitting} className="vp-btn-primary w-full py-3">
              {submitting ? (
                <Loader2 className="h-4 w-4 animate-spin" />
              ) : (
                <Lock className="h-4 w-4" />
              )}
              {submitting ? 'Authenticating…' : 'Sign In Securely'}
            </button>
          </form>

          {/* Demo evaluation accounts */}
          <div className="mt-8 rounded-xl border border-slate-200 bg-slate-50 p-4">
            <button
              type="button"
              onClick={() => setShowDemo((v) => !v)}
              className="flex w-full items-center justify-between text-left"
            >
              <span className="flex items-center gap-2 text-xs font-bold uppercase tracking-wider text-slate-700">
                <KeyRound className="h-3.5 w-3.5 text-brass" />
                Evaluation Accounts (Click to Autofill)
              </span>
              <span className="text-[11px] font-medium text-slate-500">
                {showDemo ? 'Hide' : 'Show'}
              </span>
            </button>
            {showDemo && (
              <div className="mt-3 space-y-2">
                {DEMO_ACCOUNTS.map((acc) => (
                  <button
                    key={acc.email}
                    type="button"
                    onClick={() => applyDemo(acc)}
                    className="flex w-full items-center justify-between rounded-lg border border-slate-200 bg-white px-3 py-2 text-left transition hover:border-navy/40 hover:bg-slate-50"
                  >
                    <div className="min-w-0">
                      <div className="flex items-center gap-2">
                        <span className="text-xs font-bold text-slate-900">{acc.label}</span>
                        <span
                          className={`rounded px-1.5 py-0.5 text-[10px] font-bold ${
                            acc.badge === 'ADMIN'
                              ? 'bg-navy text-brass-light'
                              : 'bg-slate-100 text-slate-600'
                          }`}
                        >
                          {acc.badge}
                        </span>
                      </div>
                      <div className="truncate font-mono text-[11px] text-slate-500">
                        {acc.email}
                      </div>
                    </div>
                    <span className="shrink-0 text-[11px] font-semibold text-navy">Fill</span>
                  </button>
                ))}
              </div>
            )}
          </div>
        </div>
      </div>
    </div>
  );
}
