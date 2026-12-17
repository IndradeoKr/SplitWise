'use client';

import {
  AlertTriangle,
  ArrowLeft,
  ArrowRight,
  Crown,
  FileClock,
  HandCoins,
  Loader2,
  Pencil,
  Plus,
  Receipt,
  Scale,
  Trash2,
  UserPlus,
  Users,
} from 'lucide-react';
import Link from 'next/link';
import { useParams } from 'next/navigation';
import React, { useMemo, useState } from 'react';
import { GroupBalancesPanel } from '@/components/balances/group-balances-panel';
import { ExpenseAuditDialog } from '@/components/expenses/expense-audit-dialog';
import { ExpenseFormDialog } from '@/components/expenses/expense-form-dialog';
import { AddMemberDialog } from '@/components/groups/add-member-dialog';
import {
  SettleUpDialog,
  SettleUpPrefill,
} from '@/components/settlements/settle-up-dialog';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card';
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from '@/components/ui/dialog';
import { Label } from '@/components/ui/label';
import { Switch } from '@/components/ui/switch';
import { Tabs, TabsContent, TabsList, TabsTrigger } from '@/components/ui/tabs';
import {
  useDeleteExpense,
  useGroup,
  useGroupBalances,
  useGroupExpenses,
  useGroupSettlements,
} from '@/hooks/use-splitwise';
import { formatCurrency, parseMoneyToMinorUnits } from '@/lib/money';
import { formatDateTime, getInitials } from '@/lib/utils';
import { useAuth } from '@/providers/auth-provider';
import { useToast } from '@/providers/toast-provider';
import { ExpenseResponseDto, SimplifiedTransferDto } from '@/types/api';

export default function GroupDetailsPage() {
  const params = useParams<{ groupId: string }>();
  const groupId = typeof params?.groupId === 'string' ? params.groupId : '';

  const { user } = useAuth();
  const toast = useToast();

  const [includeDeleted, setIncludeDeleted] = useState(false);
  const [addMemberOpen, setAddMemberOpen] = useState(false);
  const [expenseModalOpen, setExpenseModalOpen] = useState(false);
  const [editingExpense, setEditingExpense] = useState<ExpenseResponseDto | null>(null);
  const [auditExpenseId, setAuditExpenseId] = useState<string | null>(null);
  const [expenseToDelete, setExpenseToDelete] = useState<ExpenseResponseDto | null>(null);

  const [settleOpen, setSettleOpen] = useState(false);
  const [settlePrefill, setSettlePrefill] = useState<SettleUpPrefill | null>(null);

  const groupQuery = useGroup(groupId, Boolean(groupId));
  const balancesQuery = useGroupBalances(groupId, Boolean(groupId));
  const expensesQuery = useGroupExpenses(groupId, includeDeleted, Boolean(groupId));
  const settlementsQuery = useGroupSettlements(groupId, Boolean(groupId));
  const deleteExpense = useDeleteExpense(groupId);

  const group = groupQuery.data;
  const balances = balancesQuery.data;
  const expenses = expensesQuery.data ?? [];
  const settlements = settlementsQuery.data ?? [];

  const myBalanceEntry = useMemo(() => {
    if (!balances || !user) return null;
    return balances.memberBalances.find((m) => m.userId === user.id) ?? null;
  }, [balances, user]);

  const memberNameMap = useMemo(() => {
    const map = new Map<string, string>();
    for (const m of group?.members ?? []) {
      map.set(m.userId, m.user.name);
    }
    return map;
  }, [group?.members]);

  const handleOpenAddExpense = () => {
    setEditingExpense(null);
    setExpenseModalOpen(true);
  };

  const handleOpenEditExpense = (expense: ExpenseResponseDto) => {
    setEditingExpense(expense);
    setExpenseModalOpen(true);
  };

  const handleQuickSettle = (transfer: SimplifiedTransferDto) => {
    setSettlePrefill({
      groupId,
      paidBy: transfer.fromUserId,
      paidTo: transfer.toUserId,
      amount: transfer.amount,
    });
    setSettleOpen(true);
  };

  const handleConfirmDelete = async () => {
    if (!expenseToDelete) return;
    try {
      await deleteExpense.mutateAsync(expenseToDelete.id);
      toast.success(
        'Expense deleted',
        `"${expenseToDelete.description}" was soft-deleted and balances were recalculated.`,
      );
      setExpenseToDelete(null);
    } catch (err) {
      toast.error(
        'Failed to delete expense',
        err instanceof Error ? err.message : 'Unexpected error',
      );
    }
  };

  if (groupQuery.isLoading) {
    return (
      <div className="flex items-center justify-center gap-2 rounded-2xl border border-slate-200 bg-white py-20 text-sm text-slate-500">
        <Loader2 className="h-5 w-5 animate-spin text-emerald-600" />
        Loading group workspace...
      </div>
    );
  }

  if (groupQuery.isError || !group) {
    return (
      <Card>
        <CardContent className="flex flex-col items-center justify-center py-16 text-center">
          <AlertTriangle className="mb-3 h-10 w-10 text-amber-500" />
          <h2 className="text-lg font-bold text-slate-900">Group unavailable</h2>
          <p className="mt-1 max-w-md text-sm text-slate-500">
            {groupQuery.error instanceof Error
              ? groupQuery.error.message
              : 'You might not be a member of this group or it does not exist.'}
          </p>
          <Button className="mt-5" variant="outline" asChild>
            <Link href="/groups">
              <ArrowLeft className="h-4 w-4" />
              Back to Groups
            </Link>
          </Button>
        </CardContent>
      </Card>
    );
  }

  const myNetMinor = parseMoneyToMinorUnits(myBalanceEntry?.netBalance ?? '0.00') ?? 0;

  return (
    <div className="space-y-6">
      {/* Breadcrumb */}
      <div>
        <Link
          href="/groups"
          className="inline-flex items-center gap-1.5 text-xs font-semibold text-slate-500 transition-colors hover:text-emerald-700"
        >
          <ArrowLeft className="h-3.5 w-3.5" />
          Back to Groups
        </Link>
      </div>

      {/* Group Workspace Hero Header */}
      <Card className="overflow-hidden border-emerald-900/10 bg-gradient-to-r from-white via-white to-emerald-50/50">
        <CardContent className="p-6">
          <div className="flex flex-col justify-between gap-6 lg:flex-row lg:items-center">
            <div className="space-y-2">
              <div className="flex flex-wrap items-center gap-2.5">
                <Badge className="bg-emerald-700 text-white">{group.currency}</Badge>
                <span className="text-xs font-medium text-slate-500">
                  {group.members.length}{' '}
                  {group.members.length === 1 ? 'member' : 'members'}
                </span>
                {myBalanceEntry && (
                  <Badge
                    variant={
                      myNetMinor > 0
                        ? 'positive'
                        : myNetMinor < 0
                          ? 'negative'
                          : 'secondary'
                    }
                    className="tabular-nums"
                  >
                    {myNetMinor > 0
                      ? `Your net: +${formatCurrency(myBalanceEntry.netBalance, group.currency)}`
                      : myNetMinor < 0
                        ? `Your net: ${formatCurrency(myBalanceEntry.netBalance, group.currency)}`
                        : 'You are settled up'}
                  </Badge>
                )}
              </div>

              <h1 className="text-2xl font-extrabold tracking-tight text-slate-900 sm:text-3xl">
                {group.name}
              </h1>

              {/* Member Avatar Strip */}
              <div className="flex flex-wrap items-center gap-1.5 pt-1">
                {group.members.slice(0, 8).map((m) => (
                  <span
                    key={m.userId}
                    title={`${m.user.name} (${m.user.email})`}
                    className="inline-flex items-center gap-1.5 rounded-full border border-slate-200 bg-white py-0.5 pl-1 pr-2.5 text-xs text-slate-700 shadow-2xs"
                  >
                    <span className="flex h-5 w-5 items-center justify-center rounded-full bg-emerald-100 text-[10px] font-bold text-emerald-800">
                      {getInitials(m.user.name)}
                    </span>
                    <span className="max-w-[100px] truncate font-medium">
                      {m.user.name}
                    </span>
                  </span>
                ))}
                {group.members.length > 8 && (
                  <span className="text-xs text-slate-500">
                    +{group.members.length - 8} more
                  </span>
                )}
              </div>
            </div>

            {/* Action Toolbar */}
            <div className="flex flex-wrap items-center gap-2.5">
              <Button
                type="button"
                variant="outline"
                onClick={() => setAddMemberOpen(true)}
              >
                <UserPlus className="h-4 w-4 text-slate-600" />
                Add Member
              </Button>
              <Button
                type="button"
                variant="secondary"
                onClick={() => {
                  setSettlePrefill(null);
                  setSettleOpen(true);
                }}
                disabled={group.members.length < 2}
              >
                <HandCoins className="h-4 w-4" />
                Settle Up
              </Button>
              <Button type="button" onClick={handleOpenAddExpense}>
                <Plus className="h-4 w-4" />
                Add Expense
              </Button>
            </div>
          </div>
        </CardContent>
      </Card>

      {/* Main Group Tabs */}
      <Tabs defaultValue="balances" className="w-full">
        <TabsList className="grid w-full grid-cols-2 sm:inline-flex sm:w-auto sm:grid-cols-none">
          <TabsTrigger value="balances">
            <Scale className="h-4 w-4" />
            Balances
          </TabsTrigger>
          <TabsTrigger value="expenses">
            <Receipt className="h-4 w-4" />
            Expenses ({expenses.length})
          </TabsTrigger>
          <TabsTrigger value="settlements">
            <HandCoins className="h-4 w-4" />
            Settlements ({settlements.length})
          </TabsTrigger>
          <TabsTrigger value="members">
            <Users className="h-4 w-4" />
            Members ({group.members.length})
          </TabsTrigger>
        </TabsList>

        {/* BALANCES TAB */}
        <TabsContent value="balances">
          {balancesQuery.isLoading || !balances ? (
            <div className="flex items-center justify-center gap-2 rounded-2xl border border-slate-200 bg-white py-14 text-sm text-slate-500">
              <Loader2 className="h-5 w-5 animate-spin text-emerald-600" />
              Deriving group ledger...
            </div>
          ) : (
            <GroupBalancesPanel
              balances={balances}
              currentUserId={user?.id}
              onQuickSettle={handleQuickSettle}
            />
          )}
        </TabsContent>

        {/* EXPENSES TAB */}
        <TabsContent value="expenses" className="space-y-4">
          <div className="flex flex-wrap items-center justify-between gap-3 rounded-2xl border border-slate-200/80 bg-white px-4 py-3">
            <div className="flex items-center gap-2.5">
              <Switch
                id="toggle-deleted"
                checked={includeDeleted}
                onCheckedChange={setIncludeDeleted}
              />
              <Label htmlFor="toggle-deleted" className="cursor-pointer text-xs sm:text-sm">
                Show soft-deleted expenses
              </Label>
            </div>

            <Button type="button" size="sm" onClick={handleOpenAddExpense}>
              <Plus className="h-3.5 w-3.5" />
              Add Expense
            </Button>
          </div>

          {expensesQuery.isLoading ? (
            <div className="flex items-center justify-center gap-2 rounded-2xl border border-slate-200 bg-white py-14 text-sm text-slate-500">
              <Loader2 className="h-5 w-5 animate-spin text-emerald-600" />
              Loading expenses...
            </div>
          ) : expenses.length === 0 ? (
            <Card className="border-dashed">
              <CardContent className="flex flex-col items-center justify-center py-14 text-center">
                <Receipt className="mb-2 h-9 w-9 text-slate-300" />
                <p className="text-sm font-semibold text-slate-800">
                  No expenses recorded yet
                </p>
                <p className="mt-1 max-w-sm text-xs text-slate-500">
                  Add your first shared bill using Equal, Exact, or Percentage splits.
                </p>
                <Button
                  type="button"
                  size="sm"
                  className="mt-4"
                  onClick={handleOpenAddExpense}
                >
                  <Plus className="h-3.5 w-3.5" />
                  Add First Expense
                </Button>
              </CardContent>
            </Card>
          ) : (
            <div className="space-y-3">
              {expenses.map((expense) => {
                const isDeleted = Boolean(expense.deletedAt);
                const canModify =
                  !isDeleted &&
                  Boolean(
                    user &&
                      (user.id === expense.createdBy ||
                        user.id === expense.paidBy ||
                        user.id === group.createdBy),
                  );
                const payerName =
                  expense.paidByUser?.name ??
                  memberNameMap.get(expense.paidBy) ??
                  'Member';

                return (
                  <Card
                    key={expense.id}
                    className={
                      isDeleted
                        ? 'border-rose-200/70 bg-rose-50/25 opacity-80'
                        : 'transition-colors hover:border-slate-300'
                    }
                  >
                    <CardContent className="p-5">
                      <div className="flex flex-wrap items-start justify-between gap-4">
                        <div className="min-w-0 space-y-1">
                          <div className="flex flex-wrap items-center gap-2">
                            <h3
                              className={`text-base font-bold ${
                                isDeleted
                                  ? 'text-slate-500 line-through'
                                  : 'text-slate-900'
                              }`}
                            >
                              {expense.description}
                            </h3>
                            <Badge variant="outline" className="text-[11px]">
                              {expense.splitType}
                            </Badge>
                            {isDeleted && <Badge variant="negative">Deleted</Badge>}
                          </div>

                          <p className="text-xs text-slate-500">
                            Paid by{' '}
                            <span className="font-semibold text-slate-800">
                              {payerName}
                              {expense.paidBy === user?.id ? ' (You)' : ''}
                            </span>{' '}
                            • {formatDateTime(expense.createdAt)}
                          </p>
                        </div>

                        <div className="text-right">
                          <p className="text-xl font-extrabold tabular-nums text-slate-900">
                            {formatCurrency(expense.amount, group.currency)}
                          </p>
                          <p className="text-[11px] text-slate-500">
                            Split {expense.splits.length}{' '}
                            {expense.splits.length === 1 ? 'way' : 'ways'}
                          </p>
                        </div>
                      </div>

                      {/* Per-Participant Split Breakdown */}
                      <div className="mt-3.5 flex flex-wrap gap-1.5">
                        {expense.splits.map((split) => {
                          const pName =
                            split.user?.name ??
                            memberNameMap.get(split.userId) ??
                            'Member';
                          const isMe = split.userId === user?.id;
                          return (
                            <span
                              key={split.id ?? split.userId}
                              className={`inline-flex items-center gap-1.5 rounded-lg border px-2.5 py-1 text-xs ${
                                isMe
                                  ? 'border-emerald-200 bg-emerald-50/60 font-medium text-emerald-900'
                                  : 'border-slate-200/80 bg-slate-50 text-slate-700'
                              }`}
                            >
                              <span>{pName}:</span>
                              <span className="font-semibold tabular-nums">
                                {formatCurrency(split.amountOwed, group.currency)}
                              </span>
                              {split.percentage !== null &&
                                split.percentage !== undefined && (
                                  <span className="text-[11px] text-slate-400">
                                    ({split.percentage}%)
                                  </span>
                                )}
                            </span>
                          );
                        })}
                      </div>

                      {/* Card Actions */}
                      <div className="mt-4 flex flex-wrap items-center justify-end gap-2 border-t border-slate-100 pt-3">
                        <Button
                          type="button"
                          variant="ghost"
                          size="sm"
                          onClick={() => setAuditExpenseId(expense.id)}
                        >
                          <FileClock className="h-3.5 w-3.5 text-slate-500" />
                          Details & Audit Log
                        </Button>

                        {canModify && (
                          <>
                            <Button
                              type="button"
                              variant="outline"
                              size="sm"
                              onClick={() => handleOpenEditExpense(expense)}
                            >
                              <Pencil className="h-3.5 w-3.5" />
                              Edit
                            </Button>
                            <Button
                              type="button"
                              variant="outline"
                              size="sm"
                              className="border-rose-200 text-rose-600 hover:bg-rose-50 hover:text-rose-700"
                              onClick={() => setExpenseToDelete(expense)}
                            >
                              <Trash2 className="h-3.5 w-3.5" />
                              Delete
                            </Button>
                          </>
                        )}
                      </div>
                    </CardContent>
                  </Card>
                );
              })}
            </div>
          )}
        </TabsContent>

        {/* SETTLEMENTS TAB */}
        <TabsContent value="settlements">
          <Card>
            <CardHeader className="flex flex-row flex-wrap items-center justify-between gap-3 pb-4">
              <div>
                <CardTitle className="text-base">Group Settlement History</CardTitle>
                <CardDescription>
                  Recorded repayments between members of {group.name}
                </CardDescription>
              </div>
              <Button
                type="button"
                size="sm"
                onClick={() => {
                  setSettlePrefill(null);
                  setSettleOpen(true);
                }}
                disabled={group.members.length < 2}
              >
                <HandCoins className="h-3.5 w-3.5" />
                Record Settlement
              </Button>
            </CardHeader>
            <CardContent>
              {settlementsQuery.isLoading ? (
                <div className="flex items-center justify-center py-10">
                  <Loader2 className="h-5 w-5 animate-spin text-emerald-600" />
                </div>
              ) : settlements.length === 0 ? (
                <div className="rounded-xl border border-dashed border-slate-200 py-10 text-center">
                  <HandCoins className="mx-auto mb-2 h-8 w-8 text-slate-300" />
                  <p className="text-sm font-semibold text-slate-700">
                    No settlements recorded in this group
                  </p>
                  <p className="mt-0.5 text-xs text-slate-500">
                    Use the Balances tab or click Record Settlement when someone pays back.
                  </p>
                </div>
              ) : (
                <div className="divide-y divide-slate-100">
                  {settlements.map((s) => {
                    const payer =
                      s.paidByUser?.name ?? memberNameMap.get(s.paidBy) ?? 'Member';
                    const recipient =
                      s.paidToUser?.name ?? memberNameMap.get(s.paidTo) ?? 'Member';

                    return (
                      <div
                        key={s.id}
                        className="flex flex-wrap items-center justify-between gap-3 py-3.5"
                      >
                        <div className="flex items-center gap-3">
                          <div className="flex h-9 w-9 shrink-0 items-center justify-center rounded-xl bg-emerald-50 text-emerald-600">
                            <HandCoins className="h-4 w-4" />
                          </div>
                          <div>
                            <p className="flex flex-wrap items-center gap-1.5 text-sm font-medium text-slate-900">
                              <span className="font-semibold">{payer}</span>
                              <ArrowRight className="h-3.5 w-3.5 text-emerald-600" />
                              <span className="font-semibold">{recipient}</span>
                            </p>
                            <p className="text-xs text-slate-500">
                              {formatDateTime(s.createdAt)}
                              {s.note ? ` • "${s.note}"` : ''}
                            </p>
                          </div>
                        </div>

                        <Badge
                          variant="positive"
                          className="px-3 py-1 text-sm font-bold tabular-nums"
                        >
                          {formatCurrency(s.amount, group.currency)}
                        </Badge>
                      </div>
                    );
                  })}
                </div>
              )}
            </CardContent>
          </Card>
        </TabsContent>

        {/* MEMBERS TAB */}
        <TabsContent value="members">
          <Card>
            <CardHeader className="flex flex-row flex-wrap items-center justify-between gap-3 pb-4">
              <div>
                <CardTitle className="text-base">
                  Group Members ({group.members.length})
                </CardTitle>
                <CardDescription>
                  Registered users authorized to participate in {group.name}
                </CardDescription>
              </div>
              <Button
                type="button"
                size="sm"
                onClick={() => setAddMemberOpen(true)}
              >
                <UserPlus className="h-3.5 w-3.5" />
                Add Member
              </Button>
            </CardHeader>
            <CardContent>
              <div className="grid gap-3 sm:grid-cols-2">
                {group.members.map((member) => {
                  const isCreator = member.userId === group.createdBy;
                  const isMe = member.userId === user?.id;
                  const bal = balances?.memberBalances.find(
                    (b) => b.userId === member.userId,
                  );
                  const netMinor = parseMoneyToMinorUnits(bal?.netBalance ?? '0.00') ?? 0;

                  return (
                    <div
                      key={member.id}
                      className="flex items-center justify-between gap-3 rounded-xl border border-slate-200/80 bg-slate-50/40 p-3.5"
                    >
                      <div className="flex min-w-0 items-center gap-3">
                        <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-full bg-emerald-100 text-sm font-bold text-emerald-800">
                          {getInitials(member.user.name)}
                        </div>
                        <div className="min-w-0">
                          <div className="flex items-center gap-1.5">
                            <p className="truncate text-sm font-semibold text-slate-900">
                              {member.user.name}
                            </p>
                            {isMe && (
                              <Badge variant="secondary" className="text-[10px]">
                                You
                              </Badge>
                            )}
                            {isCreator && (
                              <span
                                title="Group Creator"
                                className="inline-flex items-center text-amber-500"
                              >
                                <Crown className="h-3.5 w-3.5" />
                              </span>
                            )}
                          </div>
                          <p className="truncate text-xs text-slate-500">
                            {member.user.email}
                          </p>
                          <p className="text-[11px] text-slate-400">
                            Joined {formatDateTime(member.joinedAt)}
                          </p>
                        </div>
                      </div>

                      {bal && (
                        <Badge
                          variant={
                            netMinor > 0
                              ? 'positive'
                              : netMinor < 0
                                ? 'negative'
                                : 'secondary'
                          }
                          className="shrink-0 tabular-nums"
                        >
                          {formatCurrency(bal.netBalance, group.currency, {
                            showSign: true,
                          })}
                        </Badge>
                      )}
                    </div>
                  );
                })}
              </div>
            </CardContent>
          </Card>
        </TabsContent>
      </Tabs>

      {/* Modals */}
      <AddMemberDialog
        open={addMemberOpen}
        onOpenChange={setAddMemberOpen}
        groupId={group.id}
        groupName={group.name}
        existingMembers={group.members}
      />

      <ExpenseFormDialog
        open={expenseModalOpen}
        onOpenChange={(next) => {
          setExpenseModalOpen(next);
          if (!next) setEditingExpense(null);
        }}
        groupId={group.id}
        currency={group.currency}
        members={group.members}
        currentUserId={user?.id}
        expenseToEdit={editingExpense}
      />

      <ExpenseAuditDialog
        expenseId={auditExpenseId}
        onOpenChange={(next) => {
          if (!next) setAuditExpenseId(null);
        }}
        currency={group.currency}
        members={group.members}
      />

      <SettleUpDialog
        open={settleOpen}
        onOpenChange={setSettleOpen}
        groupId={group.id}
        currency={group.currency}
        members={group.members}
        prefill={settlePrefill}
        currentUserId={user?.id}
      />

      {/* Delete Expense Confirmation Dialog */}
      <Dialog
        open={Boolean(expenseToDelete)}
        onOpenChange={(next) => {
          if (!next) setExpenseToDelete(null);
        }}
      >
        <DialogContent className="sm:max-w-md">
          <DialogHeader>
            <div className="mb-1 flex h-10 w-10 items-center justify-center rounded-xl bg-rose-50 text-rose-600">
              <Trash2 className="h-5 w-5" />
            </div>
            <DialogTitle>Delete expense?</DialogTitle>
            <DialogDescription>
              This will soft-delete{' '}
              <strong className="text-slate-900">
                &ldquo;{expenseToDelete?.description}&rdquo;
              </strong>{' '}
              (
              {expenseToDelete &&
                formatCurrency(expenseToDelete.amount, group.currency)}
              ), recalculate all group balances immediately, and record a DELETE entry
              in the audit log.
            </DialogDescription>
          </DialogHeader>
          <DialogFooter className="pt-2">
            <Button
              type="button"
              variant="outline"
              onClick={() => setExpenseToDelete(null)}
              disabled={deleteExpense.isPending}
            >
              Cancel
            </Button>
            <Button
              type="button"
              variant="destructive"
              onClick={handleConfirmDelete}
              disabled={deleteExpense.isPending}
            >
              {deleteExpense.isPending && (
                <Loader2 className="h-4 w-4 animate-spin" />
              )}
              Delete Expense
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </div>
  );
}
