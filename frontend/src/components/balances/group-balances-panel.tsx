'use client';

import { ArrowRight, CheckCircle2, HandCoins, Scale, Sparkles } from 'lucide-react';
import React from 'react';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card';
import { formatCurrency, parseMoneyToMinorUnits } from '@/lib/money';
import { getInitials } from '@/lib/utils';
import { GroupBalancesResponse, SimplifiedTransferDto } from '@/types/api';

interface GroupBalancesPanelProps {
  balances: GroupBalancesResponse;
  currentUserId?: string;
  onQuickSettle: (transfer: SimplifiedTransferDto) => void;
}

export function GroupBalancesPanel({
  balances,
  currentUserId,
  onQuickSettle,
}: GroupBalancesPanelProps) {
  const { currency, memberBalances, simplifiedTransfers } = balances;

  return (
    <div className="space-y-6">
      {/* P2 Simplified Debts Section */}
      <Card>
        <CardHeader className="pb-4">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div className="flex items-center gap-2">
              <div className="flex h-8 w-8 items-center justify-center rounded-lg bg-emerald-50 text-emerald-600">
                <Sparkles className="h-4 w-4" />
              </div>
              <div>
                <CardTitle className="text-base">Simplified Debts</CardTitle>
                <CardDescription>
                  Minimized repayments needed to settle everyone in the group to zero.
                </CardDescription>
              </div>
            </div>
            <Badge variant="secondary">
              {simplifiedTransfers.length}{' '}
              {simplifiedTransfers.length === 1 ? 'transfer' : 'transfers'}
            </Badge>
          </div>
        </CardHeader>
        <CardContent>
          {simplifiedTransfers.length === 0 ? (
            <div className="flex flex-col items-center justify-center rounded-xl border border-dashed border-emerald-200 bg-emerald-50/40 py-8 text-center">
              <CheckCircle2 className="mb-2 h-8 w-8 text-emerald-600" />
              <p className="text-sm font-semibold text-emerald-950">Everyone is all settled up!</p>
              <p className="mt-0.5 text-xs text-emerald-700">
                No outstanding balances remain in this group.
              </p>
            </div>
          ) : (
            <div className="grid gap-3 md:grid-cols-2">
              {simplifiedTransfers.map((t) => {
                const involvesCurrentUser =
                  t.fromUserId === currentUserId || t.toUserId === currentUserId;

                return (
                  <div
                    key={`${t.fromUserId}-${t.toUserId}`}
                    className={`flex flex-wrap items-center justify-between gap-3 rounded-xl border p-4 transition-all ${
                      involvesCurrentUser
                        ? 'border-emerald-200 bg-emerald-50/40'
                        : 'border-slate-200 bg-slate-50/50'
                    }`}
                  >
                    <div className="min-w-0 space-y-1">
                      <div className="flex flex-wrap items-center gap-2 text-sm">
                        <span className="font-semibold text-slate-900">
                          {t.fromUserName}
                          {t.fromUserId === currentUserId ? ' (You)' : ''}
                        </span>
                        <span className="inline-flex items-center gap-1 text-xs font-medium text-slate-500">
                          owes <ArrowRight className="h-3.5 w-3.5 text-emerald-600" />
                        </span>
                        <span className="font-semibold text-slate-900">
                          {t.toUserName}
                          {t.toUserId === currentUserId ? ' (You)' : ''}
                        </span>
                      </div>
                      <p className="text-base font-bold tabular-nums text-emerald-700">
                        {formatCurrency(t.amount, currency)}
                      </p>
                    </div>

                    <Button
                      type="button"
                      size="sm"
                      onClick={() => onQuickSettle(t)}
                      className="shrink-0"
                    >
                      <HandCoins className="h-3.5 w-3.5" />
                      Settle
                    </Button>
                  </div>
                );
              })}
            </div>
          )}
        </CardContent>
      </Card>

      {/* Authoritative Member Net Ledger Table */}
      <Card>
        <CardHeader className="pb-4">
          <div className="flex items-center gap-2">
            <div className="flex h-8 w-8 items-center justify-center rounded-lg bg-slate-100 text-slate-700">
              <Scale className="h-4 w-4" />
            </div>
            <div>
              <CardTitle className="text-base">Member Net Ledger</CardTitle>
              <CardDescription>
                Derived from ledger formula: Net = Paid − Share + Settlements Paid − Settlements Received
              </CardDescription>
            </div>
          </div>
        </CardHeader>
        <CardContent>
          <div className="overflow-x-auto rounded-xl border border-slate-200">
            <table className="w-full min-w-[640px] text-left text-sm">
              <thead className="border-b border-slate-200 bg-slate-50 text-xs font-semibold uppercase tracking-wider text-slate-500">
                <tr>
                  <th className="px-4 py-3">Member</th>
                  <th className="px-4 py-3 text-right">Total Paid</th>
                  <th className="px-4 py-3 text-right">Expense Share</th>
                  <th className="px-4 py-3 text-right">Settled Paid</th>
                  <th className="px-4 py-3 text-right">Settled Rcvd</th>
                  <th className="px-4 py-3 text-right">Net Balance</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100 bg-white">
                {memberBalances.map((m) => {
                  const netMinor = parseMoneyToMinorUnits(m.netBalance) ?? 0;
                  const isMe = m.userId === currentUserId;

                  return (
                    <tr key={m.userId} className="hover:bg-slate-50/70">
                      <td className="px-4 py-3">
                        <div className="flex items-center gap-2.5">
                          <div className="flex h-8 w-8 shrink-0 items-center justify-center rounded-full bg-emerald-100 text-xs font-semibold text-emerald-800">
                            {getInitials(m.name)}
                          </div>
                          <div>
                            <p className="font-medium text-slate-900">
                              {m.name}{' '}
                              {isMe && (
                                <span className="text-xs font-normal text-emerald-700">(You)</span>
                              )}
                            </p>
                            <p className="text-xs text-slate-500">{m.email}</p>
                          </div>
                        </div>
                      </td>
                      <td className="px-4 py-3 text-right tabular-nums text-slate-700">
                        {formatCurrency(m.totalPaid, currency)}
                      </td>
                      <td className="px-4 py-3 text-right tabular-nums text-slate-700">
                        {formatCurrency(m.totalOwed, currency)}
                      </td>
                      <td className="px-4 py-3 text-right tabular-nums text-slate-700">
                        {formatCurrency(m.settlementsPaid, currency)}
                      </td>
                      <td className="px-4 py-3 text-right tabular-nums text-slate-700">
                        {formatCurrency(m.settlementsReceived, currency)}
                      </td>
                      <td className="px-4 py-3 text-right">
                        <Badge
                          variant={
                            netMinor > 0
                              ? 'positive'
                              : netMinor < 0
                                ? 'negative'
                                : 'secondary'
                          }
                          className="tabular-nums font-semibold"
                        >
                          {formatCurrency(m.netBalance, currency, { showSign: true })}
                        </Badge>
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        </CardContent>
      </Card>
    </div>
  );
}
