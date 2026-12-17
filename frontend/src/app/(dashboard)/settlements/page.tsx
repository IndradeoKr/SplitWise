'use client';

import {
  ArrowDownLeft,
  ArrowRight,
  ArrowUpRight,
  Filter,
  HandCoins,
  Loader2,
} from 'lucide-react';
import Link from 'next/link';
import React, { useMemo, useState } from 'react';
import { SettleUpDialog } from '@/components/settlements/settle-up-dialog';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card';
import { useGroups, useMySettlements } from '@/hooks/use-splitwise';
import {
  formatCurrency,
  formatMinorUnitsToDecimal,
  parseMoneyToMinorUnits,
} from '@/lib/money';
import { formatDateTime } from '@/lib/utils';
import { useAuth } from '@/providers/auth-provider';

export default function SettlementsPage() {
  const { user } = useAuth();
  const settlementsQuery = useMySettlements(true);
  const groupsQuery = useGroups(true);

  const [selectedGroupFilter, setSelectedGroupFilter] = useState<string>('ALL');
  const [settleOpen, setSettleOpen] = useState(false);

  const settlements = useMemo(
    () => settlementsQuery.data ?? [],
    [settlementsQuery.data],
  );
  const groups = groupsQuery.data ?? [];

  const filteredSettlements = useMemo(() => {
    if (selectedGroupFilter === 'ALL') return settlements;
    return settlements.filter((s) => s.groupId === selectedGroupFilter);
  }, [settlements, selectedGroupFilter]);

  const personalTotalsByCurrency = useMemo(() => {
    const acc: Record<string, { paidMinor: number; receivedMinor: number }> = {};
    if (!user) return acc;

    for (const s of filteredSettlements) {
      const curr = (s.currency ?? 'INR').toUpperCase();
      if (!acc[curr]) acc[curr] = { paidMinor: 0, receivedMinor: 0 };
      const minor = parseMoneyToMinorUnits(s.amount) ?? 0;
      if (s.paidBy === user.id) {
        acc[curr].paidMinor += minor;
      } else if (s.paidTo === user.id) {
        acc[curr].receivedMinor += minor;
      }
    }
    return acc;
  }, [filteredSettlements, user]);

  const summaryCurrencies = Object.entries(personalTotalsByCurrency);

  return (
    <div className="space-y-6">
      {/* Header */}
      <div className="flex flex-wrap items-center justify-between gap-4">
        <div>
          <h1 className="text-2xl font-bold tracking-tight text-slate-900 sm:text-3xl">
            Settlements
          </h1>
          <p className="mt-1 text-sm text-slate-500">
            Global repayment history across all your groups.
          </p>
        </div>

        <Button
          type="button"
          onClick={() => setSettleOpen(true)}
          disabled={groups.length === 0}
        >
          <HandCoins className="h-4 w-4" />
          Record Settlement
        </Button>
      </div>

      {/* Personal Settlement Summary Cards */}
      {summaryCurrencies.length > 0 && (
        <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
          {summaryCurrencies.map(([currency, stats]) => (
            <React.Fragment key={currency}>
              <Card>
                <CardContent className="flex items-center justify-between p-5">
                  <div>
                    <p className="text-xs font-semibold uppercase tracking-wider text-slate-500">
                      Repayments You Sent ({currency})
                    </p>
                    <p className="mt-1.5 text-2xl font-extrabold tabular-nums text-slate-900">
                      {formatCurrency(
                        formatMinorUnitsToDecimal(stats.paidMinor),
                        currency,
                      )}
                    </p>
                  </div>
                  <div className="flex h-10 w-10 items-center justify-center rounded-xl bg-slate-100 text-slate-700">
                    <ArrowUpRight className="h-5 w-5" />
                  </div>
                </CardContent>
              </Card>

              <Card>
                <CardContent className="flex items-center justify-between p-5">
                  <div>
                    <p className="text-xs font-semibold uppercase tracking-wider text-emerald-800">
                      Repayments You Received ({currency})
                    </p>
                    <p className="mt-1.5 text-2xl font-extrabold tabular-nums text-emerald-700">
                      {formatCurrency(
                        formatMinorUnitsToDecimal(stats.receivedMinor),
                        currency,
                      )}
                    </p>
                  </div>
                  <div className="flex h-10 w-10 items-center justify-center rounded-xl bg-emerald-50 text-emerald-600">
                    <ArrowDownLeft className="h-5 w-5" />
                  </div>
                </CardContent>
              </Card>
            </React.Fragment>
          ))}
        </div>
      )}

      {/* Filter + Settlement Ledger Card */}
      <Card>
        <CardHeader className="flex flex-col justify-between gap-4 pb-4 sm:flex-row sm:items-center">
          <div>
            <CardTitle className="text-lg">
              Settlement Ledger ({filteredSettlements.length})
            </CardTitle>
            <CardDescription>
              Sorted newest first • Protected by per-group idempotency keys
            </CardDescription>
          </div>

          <div className="flex items-center gap-2">
            <Filter className="h-4 w-4 text-slate-400" />
            <select
              aria-label="Filter settlements by group"
              value={selectedGroupFilter}
              onChange={(e) => setSelectedGroupFilter(e.target.value)}
              className="flex h-9 rounded-lg border border-slate-200 bg-white px-3 py-1.5 text-xs font-medium text-slate-800 shadow-2xs focus:border-emerald-500 focus:outline-none focus:ring-2 focus:ring-emerald-500/20 sm:text-sm"
            >
              <option value="ALL">All Groups ({settlements.length})</option>
              {groups.map((g) => (
                <option key={g.id} value={g.id}>
                  {g.name} ({g.currency})
                </option>
              ))}
            </select>
          </div>
        </CardHeader>

        <CardContent>
          {settlementsQuery.isLoading ? (
            <div className="flex items-center justify-center gap-2 py-14 text-sm text-slate-500">
              <Loader2 className="h-5 w-5 animate-spin text-emerald-600" />
              Loading settlement history...
            </div>
          ) : filteredSettlements.length === 0 ? (
            <div className="flex flex-col items-center justify-center rounded-xl border border-dashed border-slate-200 py-14 text-center">
              <HandCoins className="mb-2 h-9 w-9 text-slate-300" />
              <p className="text-sm font-semibold text-slate-800">
                No settlements found
              </p>
              <p className="mt-1 max-w-sm text-xs text-slate-500">
                {groups.length === 0
                  ? 'Create a group and add shared expenses first.'
                  : 'Record a repayment whenever someone settles an outstanding group debt.'}
              </p>
              {groups.length > 0 && (
                <Button
                  type="button"
                  size="sm"
                  className="mt-4"
                  onClick={() => setSettleOpen(true)}
                >
                  <HandCoins className="h-3.5 w-3.5" />
                  Record Settlement
                </Button>
              )}
            </div>
          ) : (
            <div className="divide-y divide-slate-100">
              {filteredSettlements.map((s) => {
                const isPayerMe = s.paidBy === user?.id;
                const isRecipientMe = s.paidTo === user?.id;
                const currency = s.currency ?? 'INR';

                return (
                  <div
                    key={s.id}
                    className="flex flex-wrap items-center justify-between gap-4 py-4"
                  >
                    <div className="flex items-start gap-3.5">
                      <div
                        className={`mt-0.5 flex h-10 w-10 shrink-0 items-center justify-center rounded-xl ${
                          isRecipientMe
                            ? 'bg-emerald-50 text-emerald-600'
                            : isPayerMe
                              ? 'bg-teal-50 text-teal-700'
                              : 'bg-slate-100 text-slate-600'
                        }`}
                      >
                        <HandCoins className="h-5 w-5" />
                      </div>

                      <div className="space-y-1">
                        <div className="flex flex-wrap items-center gap-1.5 text-sm">
                          <span className="font-semibold text-slate-900">
                            {s.paidByUser?.name ?? 'Member'}
                            {isPayerMe ? ' (You)' : ''}
                          </span>
                          <ArrowRight className="h-3.5 w-3.5 text-emerald-600" />
                          <span className="font-semibold text-slate-900">
                            {s.paidToUser?.name ?? 'Member'}
                            {isRecipientMe ? ' (You)' : ''}
                          </span>
                        </div>

                        <div className="flex flex-wrap items-center gap-2 text-xs text-slate-500">
                          <Link
                            href={`/groups/${s.groupId}`}
                            className="font-semibold text-emerald-700 hover:underline"
                          >
                            {s.groupName ?? 'View Group'}
                          </Link>
                          <span>•</span>
                          <span>{formatDateTime(s.createdAt)}</span>
                          {s.note && (
                            <>
                              <span>•</span>
                              <span className="italic text-slate-600">
                                &ldquo;{s.note}&rdquo;
                              </span>
                            </>
                          )}
                        </div>
                      </div>
                    </div>

                    <div className="flex items-center gap-2">
                      {isRecipientMe && (
                        <Badge variant="positive">Received</Badge>
                      )}
                      {isPayerMe && <Badge variant="secondary">Paid</Badge>}
                      <span className="text-base font-extrabold tabular-nums text-slate-900">
                        {formatCurrency(s.amount, currency)}
                      </span>
                    </div>
                  </div>
                );
              })}
            </div>
          )}
        </CardContent>
      </Card>

      <SettleUpDialog
        open={settleOpen}
        onOpenChange={setSettleOpen}
        availableGroups={groups}
        prefill={
          selectedGroupFilter !== 'ALL'
            ? { groupId: selectedGroupFilter }
            : null
        }
        currentUserId={user?.id}
      />
    </div>
  );
}
