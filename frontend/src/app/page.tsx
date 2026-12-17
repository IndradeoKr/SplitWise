'use client';

import {
  ArrowRight,
  Calculator,
  CheckCircle2,
  HandCoins,
  Layers,
  ShieldCheck,
  Sparkles,
  Users,
} from 'lucide-react';
import Link from 'next/link';
import React from 'react';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { useAuth } from '@/providers/auth-provider';

export default function LandingPage() {
  const { isAuthenticated, isLoading, user } = useAuth();

  return (
    <div className="min-h-screen bg-gradient-to-b from-emerald-50/70 via-white to-slate-50">
      {/* Top Navbar */}
      <header className="sticky top-0 z-30 border-b border-emerald-900/5 bg-white/80 backdrop-blur-md">
        <div className="mx-auto flex h-16 max-w-6xl items-center justify-between px-4 sm:px-6">
          <Link href="/" className="flex items-center gap-2.5">
            <div className="flex h-9 w-9 items-center justify-center rounded-xl bg-emerald-600 text-white shadow-sm shadow-emerald-600/25">
              <Layers className="h-5 w-5" />
            </div>
            <span className="text-lg font-bold tracking-tight text-slate-900">
              Split<span className="text-emerald-600">Wise</span>
            </span>
          </Link>

          <div className="flex items-center gap-3">
            {!isLoading && isAuthenticated ? (
              <>
                <span className="hidden text-sm text-slate-600 sm:inline">
                  Signed in as <strong className="text-slate-900">{user?.name}</strong>
                </span>
                <Button asChild>
                  <Link href="/dashboard">
                    Open Dashboard
                    <ArrowRight className="h-4 w-4" />
                  </Link>
                </Button>
              </>
            ) : (
              <>
                <Button variant="ghost" asChild>
                  <Link href="/login">Sign in</Link>
                </Button>
                <Button asChild>
                  <Link href="/register">
                    Get Started
                    <ArrowRight className="h-4 w-4" />
                  </Link>
                </Button>
              </>
            )}
          </div>
        </div>
      </header>

      {/* Hero Section */}
      <main className="mx-auto max-w-6xl px-4 py-16 sm:px-6 lg:py-24">
        <div className="grid items-center gap-12 lg:grid-cols-12">
          <div className="space-y-6 lg:col-span-7">
            <Badge variant="positive" className="gap-1.5 px-3 py-1 text-xs">
              <Sparkles className="h-3.5 w-3.5" />
              Precision Financial Ledger • Zero Floating-Point Drift
            </Badge>

            <h1 className="text-4xl font-extrabold tracking-tight text-slate-900 sm:text-5xl lg:leading-[1.12]">
              Split group expenses fairly.{' '}
              <span className="bg-gradient-to-r from-emerald-600 to-teal-600 bg-clip-text text-transparent">
                Settle debts in fewer transfers.
              </span>
            </h1>

            <p className="max-w-xl text-base leading-relaxed text-slate-600 sm:text-lg">
              Built for trips, flatmates, and teams. Track equal, exact, and percentage splits
              down to the single paisa, inspect full expense audit logs, and simplify group
              repayments automatically.
            </p>

            <div className="flex flex-wrap items-center gap-3 pt-2">
              {isAuthenticated ? (
                <Button size="lg" asChild>
                  <Link href="/dashboard">
                    Go to Your Dashboard
                    <ArrowRight className="h-4 w-4" />
                  </Link>
                </Button>
              ) : (
                <>
                  <Button size="lg" asChild>
                    <Link href="/register">
                      Create Free Account
                      <ArrowRight className="h-4 w-4" />
                    </Link>
                  </Button>
                  <Button size="lg" variant="outline" asChild>
                    <Link href="/login">Sign in to existing account</Link>
                  </Button>
                </>
              )}
            </div>

            <div className="grid grid-cols-3 gap-4 border-t border-slate-200/80 pt-6 text-xs text-slate-600 sm:text-sm">
              <div className="flex items-center gap-2">
                <CheckCircle2 className="h-4 w-4 shrink-0 text-emerald-600" />
                <span>Equal, Exact & % Splits</span>
              </div>
              <div className="flex items-center gap-2">
                <CheckCircle2 className="h-4 w-4 shrink-0 text-emerald-600" />
                <span>Simplified Debts</span>
              </div>
              <div className="flex items-center gap-2">
                <CheckCircle2 className="h-4 w-4 shrink-0 text-emerald-600" />
                <span>Audit Trail & History</span>
              </div>
            </div>
          </div>

          {/* Interactive Ledger Preview Card */}
          <div className="lg:col-span-5">
            <div className="rounded-3xl border border-emerald-900/10 bg-white p-6 shadow-xl shadow-emerald-950/5">
              <div className="flex items-center justify-between border-b border-slate-100 pb-4">
                <div>
                  <p className="text-xs font-semibold uppercase tracking-wider text-emerald-700">
                    Goa Trip • INR
                  </p>
                  <h2 className="text-lg font-bold text-slate-900">Beachfront Dinner</h2>
                </div>
                <span className="rounded-xl bg-emerald-50 px-3 py-1.5 text-base font-bold tabular-nums text-emerald-800">
                  ₹900.00
                </span>
              </div>

              <div className="mt-4 space-y-2.5 text-sm">
                <div className="flex items-center justify-between rounded-xl bg-slate-50 px-3.5 py-2.5">
                  <div>
                    <p className="font-semibold text-slate-900">Indradeo</p>
                    <p className="text-xs text-slate-500">Paid ₹900.00 • Share ₹300.00</p>
                  </div>
                  <Badge variant="positive" className="tabular-nums">
                    +₹600.00
                  </Badge>
                </div>

                <div className="flex items-center justify-between rounded-xl bg-slate-50 px-3.5 py-2.5">
                  <div>
                    <p className="font-semibold text-slate-900">Ayush</p>
                    <p className="text-xs text-slate-500">Paid ₹0.00 • Share ₹300.00</p>
                  </div>
                  <Badge variant="negative" className="tabular-nums">
                    -₹300.00
                  </Badge>
                </div>

                <div className="flex items-center justify-between rounded-xl bg-slate-50 px-3.5 py-2.5">
                  <div>
                    <p className="font-semibold text-slate-900">Rahul</p>
                    <p className="text-xs text-slate-500">Paid ₹0.00 • Share ₹300.00</p>
                  </div>
                  <Badge variant="negative" className="tabular-nums">
                    -₹300.00
                  </Badge>
                </div>
              </div>

              <div className="mt-4 rounded-xl border border-emerald-200/80 bg-emerald-50/60 p-3.5 text-xs text-emerald-900">
                <p className="font-semibold">Simplified Settlement Plan</p>
                <p className="mt-1 text-emerald-800">
                  Ayush → Indradeo <strong>₹300.00</strong> • Rahul → Indradeo{' '}
                  <strong>₹300.00</strong>
                </p>
              </div>
            </div>
          </div>
        </div>

        {/* Feature Grid */}
        <section className="mt-20 grid gap-6 sm:grid-cols-2 lg:grid-cols-4">
          <div className="rounded-2xl border border-slate-200/80 bg-white p-5 shadow-xs">
            <div className="mb-3 flex h-10 w-10 items-center justify-center rounded-xl bg-emerald-50 text-emerald-600">
              <Calculator className="h-5 w-5" />
            </div>
            <h3 className="font-semibold text-slate-900">Deterministic Paise Math</h3>
            <p className="mt-1.5 text-xs leading-relaxed text-slate-600">
              ₹100.00 split 3 ways allocates ₹33.34, ₹33.33, and ₹33.33 deterministically with
              zero rounding loss.
            </p>
          </div>

          <div className="rounded-2xl border border-slate-200/80 bg-white p-5 shadow-xs">
            <div className="mb-3 flex h-10 w-10 items-center justify-center rounded-xl bg-teal-50 text-teal-600">
              <Users className="h-5 w-5" />
            </div>
            <h3 className="font-semibold text-slate-900">Multi-Currency Groups</h3>
            <p className="mt-1.5 text-xs leading-relaxed text-slate-600">
              Organize separate ledgers in INR, USD, EUR, GBP, AED, or SGD without cross-currency
              confusion.
            </p>
          </div>

          <div className="rounded-2xl border border-slate-200/80 bg-white p-5 shadow-xs">
            <div className="mb-3 flex h-10 w-10 items-center justify-center rounded-xl bg-emerald-50 text-emerald-600">
              <HandCoins className="h-5 w-5" />
            </div>
            <h3 className="font-semibold text-slate-900">Idempotent Settlements</h3>
            <p className="mt-1.5 text-xs leading-relaxed text-slate-600">
              UUID idempotency keys prevent duplicate settlement entries even on flaky mobile
              connections.
            </p>
          </div>

          <div className="rounded-2xl border border-slate-200/80 bg-white p-5 shadow-xs">
            <div className="mb-3 flex h-10 w-10 items-center justify-center rounded-xl bg-teal-50 text-teal-600">
              <ShieldCheck className="h-5 w-5" />
            </div>
            <h3 className="font-semibold text-slate-900">Immutable Audit Logs</h3>
            <p className="mt-1.5 text-xs leading-relaxed text-slate-600">
              Every create, edit, and soft-delete operation records before/after snapshots and
              notifies members.
            </p>
          </div>
        </section>
      </main>
    </div>
  );
}
