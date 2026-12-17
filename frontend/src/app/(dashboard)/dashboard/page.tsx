'use client';

import {
  ArrowDownLeft,
  ArrowRight,
  ArrowUpRight,
  CheckCircle2,
  FolderPlus,
  HandCoins,
  Loader2,
  Scale,
  Users,
} from 'lucide-react';
import Link from 'next/link';
import React, { useMemo, useState } from 'react';
import { CreateGroupDialog } from '@/components/groups/create-group-dialog';
import {
  SettleUpDialog,
  SettleUpPrefill,
} from '@/components/settlements/settle-up-dialog';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card';
import { useGroups, useMyBalances, useMySettlements } from '@/hooks/use-splitwise';
import { formatCurrency, parseMoneyToMinorUnits } from '@/lib/money';
import { formatRelativeDate } from '@/lib/utils';
import { useAuth } from '@/providers/auth-provider';

export default function DashboardPage() {
  const { user } = useAuth();
  const balancesQuery = useMyBalances(true);
  const groupsQuery = useGroups(true);
  const settlementsQuery = useMySettlements(true);

  const [createGroupOpen, setCreateGroupOpen] = useState(false);
  const [settleOpen, setSettleOpen] = useState(false);
  const [settlePrefill, setSettlePrefill] = useState<SettleUpPrefill | null>(null);

  const totalsEntries = useMemo(() => {
    const map = balancesQuery.data?.totalsByCurrency ?? {};
    const entries = Object.entries(map);
    if (entries.length === 0) {
      return [
        [
          'INR',
          {
            totalPaid: '0.00',
            totalShare: '0.00',
            totalOwed: '0.00',
            totalReceivable: '0.00',
            netBalance: '0.00',
          },
        ] as const,
      ];
    }
    return entries;
  }, [balancesQuery.data?.totalsByCurrency]);

  const personalTransfers = useMemo(() => {
    if (!balancesQuery.data?.groups || !user) return [];
    const list: Array<{
      groupId: string;
      groupName: string;
      currency: string;
      fromUserId: string;
      fromUserName: string;
      toUserId: string;
      toUserName: string;
      amount: string;
      direction: 'YOU_OWE' | 'OWES_YOU';
    }> = [];

    for (const grp of balancesQuery.data.groups) {
      for (const t of grp.simplifiedTransfers) {
        if (t.fromUserId === user.id) {
          list.push({
            ...t,
            groupId: grp.groupId,
            groupName: grp.groupName,
            currency: grp.currency,
            direction: 'YOU_OWE',
          });
        } else if (t.toUserId === user.id) {
          list.push({
            ...t,
            groupId: grp.groupId,
            groupName: grp.groupName,
            currency: grp.currency,
            direction: 'OWES_YOU',
          });
        }
      }
    }
    return list;
  }, [balancesQuery.data?.groups, user]);

  const groups = groupsQuery.data ?? [];
  const recentSettlements = (settlementsQuery.data ?? []).slice(0, 6);

  const handleOpenQuickSettle = (prefill: SettleUpPrefill) => {
    setSettlePrefill(prefill);
    setSettleOpen(true);
  };

  return (
    <div className="space-y-8">
      {/* Page Header */}
      <div className="flex flex-wrap items-center justify-between gap-4">
        <div>
          <h1 className="text-2xl font-bold tracking-tight text-slate-900 sm:text-3xl">
            Financial Overview
          </h1>
          <p className="mt-1 text-sm text-slate-500">
            Live balances derived across your groups, expenses, and settlements.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2.5">
          {groups.length > 0 && (
            <Button
              type="button"
              variant="outline"
              onClick={() => {
                setSettlePrefill(null);
                setSettleOpen(true);
              }}
            >
              <HandCoins className="h-4 w-4 text-emerald-600" />
              Settle Up
            </Button>
          )}
          <Button type="button" onClick={() => setCreateGroupOpen(true)}>
            <FolderPlus className="h-4 w-4" />
            New Group
          </Button>
        </div>
      </div>

      {/* Balance Summary Cards by Currency */}
      {balancesQuery.isLoading ? (
        <div className="flex items-center justify-center gap-2 rounded-2xl border border-slate-200 bg-white py-12 text-sm text-slate-500">
          <Loader2 className="h-5 w-5 animate-spin text-emerald-600" />
          Calculating your balances...
        </div>
      ) : (
        <div className="space-y-4">
          {totalsEntries.map(([currency, totals]) => {
            const netMinor = parseMoneyToMinorUnits(totals.netBalance) ?? 0;

            return (
              <div key={currency} className="space-y-2">
                {totalsEntries.length > 1 && (
                  <p className="text-xs font-semibold uppercase tracking-wider text-slate-500">
                    {currency} Ledger Totals
                  </p>
                )}
                <div className="grid gap-4 sm:grid-cols-3">
                  {/* Net Position */}
                  <Card className="border-slate-200/90">
                    <CardContent className="p-5">
                      <div className="flex items-center justify-between">
                        <span className="text-xs font-semibold uppercase tracking-wider text-slate-500">
                          Net Balance ({currency})
                        </span>
                        <div className="flex h-8 w-8 items-center justify-center rounded-lg bg-slate-100 text-slate-700">
                          <Scale className="h-4 w-4" />
                        </div>
                      </div>
                      <p
                        className={`mt-2 text-2xl font-extrabold tabular-nums ${
                          netMinor > 0
                            ? 'text-emerald-700'
                            : netMinor < 0
                              ? 'text-rose-600'
                              : 'text-slate-900'
                        }`}
                      >
                        {formatCurrency(totals.netBalance, currency, { showSign: true })}
                      </p>
                      <p className="mt-1 text-xs text-slate-500">
                        Paid {formatCurrency(totals.totalPaid, currency)} • Share{' '}
                        {formatCurrency(totals.totalShare, currency)}
                      </p>
                    </CardContent>
                  </Card>

                  {/* You Are Owed */}
                  <Card className="border-emerald-200/70 bg-gradient-to-br from-white to-emerald-50/35">
                    <CardContent className="p-5">
                      <div className="flex items-center justify-between">
                        <span className="text-xs font-semibold uppercase tracking-wider text-emerald-800">
                          You Are Owed
                        </span>
                        <div className="flex h-8 w-8 items-center justify-center rounded-lg bg-emerald-100 text-emerald-700">
                          <ArrowDownLeft className="h-4 w-4" />
                        </div>
                      </div>
                      <p className="mt-2 text-2xl font-extrabold tabular-nums text-emerald-700">
                        {formatCurrency(totals.totalReceivable, currency)}
                      </p>
                      <p className="mt-1 text-xs text-slate-500">
                        Total receivable across {currency} groups
                      </p>
                    </CardContent>
                  </Card>

                  {/* You Owe */}
                  <Card className="border-rose-200/70 bg-gradient-to-br from-white to-rose-50/30">
                    <CardContent className="p-5">
                      <div className="flex items-center justify-between">
                        <span className="text-xs font-semibold uppercase tracking-wider text-rose-800">
                          You Owe
                        </span>
                        <div className="flex h-8 w-8 items-center justify-center rounded-lg bg-rose-100 text-rose-700">
                          <ArrowUpRight className="h-4 w-4" />
                        </div>
                      </div>
                      <p className="mt-2 text-2xl font-extrabold tabular-nums text-rose-600">
                        {formatCurrency(totals.totalOwed, currency)}
                      </p>
                      <p className="mt-1 text-xs text-slate-500">
                        Total owed across {currency} groups
                      </p>
                    </CardContent>
                  </Card>
                </div>
              </div>
            );
          })}
        </div>
      )}

      {/* Two-Column Workspace: Simplified Quick Settle + Active Groups */}
      <div className="grid gap-6 lg:grid-cols-12">
        {/* Who you owe / Who owes you */}
        <Card className="lg:col-span-7">
          <CardHeader className="pb-4">
            <CardTitle className="text-lg">Who You Owe & Who Owes You</CardTitle>
            <CardDescription>
              Simplified repayments involving you — settle any balance in one click.
            </CardDescription>
          </CardHeader>
          <CardContent>
            {personalTransfers.length === 0 ? (
              <div className="flex flex-col items-center justify-center rounded-xl border border-dashed border-slate-200 py-10 text-center">
                <CheckCircle2 className="mb-2 h-8 w-8 text-emerald-500" />
                <p className="text-sm font-semibold text-slate-800">
                  No pending personal repayments
                </p>
                <p className="mt-0.5 text-xs text-slate-500">
                  Add an expense inside a group to start splitting bills.
                </p>
              </div>
            ) : (
              <div className="space-y-3">
                {personalTransfers.map((item) => (
                  <div
                    key={`${item.groupId}-${item.fromUserId}-${item.toUserId}`}
                    className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-slate-200/90 bg-slate-50/50 p-3.5"
                  >
                    <div className="min-w-0 space-y-1">
                      <div className="flex items-center gap-2">
                        <Badge
                          variant={item.direction === 'OWES_YOU' ? 'positive' : 'negative'}
                        >
                          {item.direction === 'OWES_YOU' ? 'Owes you' : 'You owe'}
                        </Badge>
                        <Link
                          href={`/groups/${item.groupId}`}
                          className="truncate text-xs font-medium text-slate-500 hover:text-emerald-700 hover:underline"
                        >
                          {item.groupName}
                        </Link>
                      </div>

                      <p className="text-sm font-medium text-slate-900">
                        {item.direction === 'OWES_YOU' ? (
                          <>
                            <strong>{item.fromUserName}</strong> owes you{' '}
                            <span className="font-bold tabular-nums text-emerald-700">
                              {formatCurrency(item.amount, item.currency)}
                            </span>
                          </>
                        ) : (
                          <>
                            You owe <strong>{item.toUserName}</strong>{' '}
                            <span className="font-bold tabular-nums text-rose-600">
                              {formatCurrency(item.amount, item.currency)}
                            </span>
                          </>
                        )}
                      </p>
                    </div>

                    <Button
                      type="button"
                      size="sm"
                      variant={item.direction === 'YOU_OWE' ? 'default' : 'outline'}
                      onClick={() =>
                        handleOpenQuickSettle({
                          groupId: item.groupId,
                          paidBy: item.fromUserId,
                          paidTo: item.toUserId,
                          amount: item.amount,
                        })
                      }
                    >
                      <HandCoins className="h-3.5 w-3.5" />
                      Settle
                    </Button>
                  </div>
                ))}
              </div>
            )}
          </CardContent>
        </Card>

        {/* Active Groups Overview */}
        <Card className="lg:col-span-5">
          <CardHeader className="flex flex-row items-center justify-between pb-4">
            <div>
              <CardTitle className="text-lg">Your Groups</CardTitle>
              <CardDescription>{groups.length} active shared ledgers</CardDescription>
            </div>
            <Button variant="ghost" size="sm" asChild>
              <Link href="/groups">
                View all <ArrowRight className="h-3.5 w-3.5" />
              </Link>
            </Button>
          </CardHeader>
          <CardContent>
            {groupsQuery.isLoading ? (
              <div className="flex items-center justify-center py-8">
                <Loader2 className="h-5 w-5 animate-spin text-emerald-600" />
              </div>
            ) : groups.length === 0 ? (
              <div className="rounded-xl border border-dashed border-slate-200 p-6 text-center">
                <Users className="mx-auto mb-2 h-7 w-7 text-slate-400" />
                <p className="text-sm font-semibold text-slate-800">No groups yet</p>
                <p className="mt-1 text-xs text-slate-500">
                  Create your first group to invite friends and add expenses.
                </p>
                <Button
                  type="button"
                  size="sm"
                  className="mt-4"
                  onClick={() => setCreateGroupOpen(true)}
                >
                  <FolderPlus className="h-3.5 w-3.5" />
                  Create Group
                </Button>
              </div>
            ) : (
              <div className="space-y-2.5">
                {groups.slice(0, 5).map((grp) => {
                  const netMinor = parseMoneyToMinorUnits(grp.myNetBalance) ?? 0;
                  return (
                    <Link
                      key={grp.id}
                      href={`/groups/${grp.id}`}
                      className="flex items-center justify-between rounded-xl border border-slate-200/80 bg-white px-3.5 py-3 transition-all hover:border-emerald-300 hover:shadow-xs"
                    >
                      <div className="min-w-0">
                        <p className="truncate text-sm font-semibold text-slate-900">
                          {grp.name}
                        </p>
                        <p className="text-xs text-slate-500">
                          {grp.memberCount} {grp.memberCount === 1 ? 'member' : 'members'} •{' '}
                          {grp.currency}
                        </p>
                      </div>
                      <Badge
                        variant={
                          netMinor > 0
                            ? 'positive'
                            : netMinor < 0
                              ? 'negative'
                              : 'secondary'
                        }
                        className="tabular-nums"
                      >
                        {netMinor === 0
                          ? 'Settled'
                          : formatCurrency(grp.myNetBalance, grp.currency, {
                              showSign: true,
                            })}
                      </Badge>
                    </Link>
                  );
                })}
              </div>
            )}
          </CardContent>
        </Card>
      </div>

      {/* Recent Settlements Activity */}
      <Card>
        <CardHeader className="flex flex-row items-center justify-between pb-4">
          <div>
            <CardTitle className="text-lg">Recent Settlements</CardTitle>
            <CardDescription>Latest repayments recorded across your groups</CardDescription>
          </div>
          <Button variant="ghost" size="sm" asChild>
            <Link href="/settlements">
              All settlements <ArrowRight className="h-3.5 w-3.5" />
            </Link>
          </Button>
        </CardHeader>
        <CardContent>
          {settlementsQuery.isLoading ? (
            <div className="flex items-center justify-center py-8">
              <Loader2 className="h-5 w-5 animate-spin text-emerald-600" />
            </div>
          ) : recentSettlements.length === 0 ? (
            <p className="rounded-xl border border-dashed border-slate-200 py-8 text-center text-xs text-slate-500">
              No settlements recorded yet.
            </p>
          ) : (
            <div className="divide-y divide-slate-100">
              {recentSettlements.map((s) => (
                <div
                  key={s.id}
                  className="flex flex-wrap items-center justify-between gap-3 py-3 text-sm"
                >
                  <div className="flex items-center gap-3">
                    <div className="flex h-9 w-9 shrink-0 items-center justify-center rounded-xl bg-emerald-50 text-emerald-600">
                      <HandCoins className="h-4 w-4" />
                    </div>
                    <div>
                      <p className="text-slate-900">
                        <span className="font-semibold">
                          {s.paidByUser?.name ?? 'Member'}
                        </span>{' '}
                        paid{' '}
                        <span className="font-semibold">
                          {s.paidToUser?.name ?? 'Member'}
                        </span>
                      </p>
                      <p className="text-xs text-slate-500">
                        {s.groupName && (
                          <Link
                            href={`/groups/${s.groupId}`}
                            className="font-medium text-emerald-700 hover:underline"
                          >
                            {s.groupName}
                          </Link>
                        )}{' '}
                        • {formatRelativeDate(s.createdAt)}
                        {s.note ? ` • "${s.note}"` : ''}
                      </p>
                    </div>
                  </div>
                  <span className="font-bold tabular-nums text-emerald-700">
                    {formatCurrency(s.amount, s.currency ?? 'INR')}
                  </span>
                </div>
              ))}
            </div>
          )}
        </CardContent>
      </Card>

      <CreateGroupDialog open={createGroupOpen} onOpenChange={setCreateGroupOpen} />

      <SettleUpDialog
        open={settleOpen}
        onOpenChange={setSettleOpen}
        availableGroups={groups}
        prefill={settlePrefill}
        currentUserId={user?.id}
      />
    </div>
  );
}
