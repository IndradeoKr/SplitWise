'use client';

import { FileClock, History, Loader2, ReceiptText } from 'lucide-react';
import React from 'react';
import { Badge } from '@/components/ui/badge';
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle,
} from '@/components/ui/dialog';
import { Separator } from '@/components/ui/separator';
import { useExpenseDetail } from '@/hooks/use-splitwise';
import { formatCurrency } from '@/lib/money';
import { formatDateTime } from '@/lib/utils';
import { ExpenseAuditLogDto, GroupMemberDto } from '@/types/api';

interface ExpenseAuditDialogProps {
  expenseId: string | null;
  onOpenChange: (open: boolean) => void;
  currency: string;
  members: GroupMemberDto[];
}

function getAuditActorLabel(log: ExpenseAuditLogDto, members: GroupMemberDto[]): string {
  const userObj = log.changedByUser ?? log.performedByUser ?? log.user;
  if (userObj?.name) return userObj.name;
  const actorId = log.changedBy ?? log.performedBy;
  if (actorId) {
    const found = members.find((m) => m.userId === actorId);
    if (found) return found.user.name;
    return `User ${actorId.slice(0, 8)}`;
  }
  return 'Group Member';
}

function summarizeStateSnapshot(
  state: Record<string, unknown> | null | undefined,
  currency: string,
): string | null {
  if (!state || typeof state !== 'object') return null;
  const parts: string[] = [];
  if (typeof state.description === 'string') {
    parts.push(`"${state.description}"`);
  }
  if (typeof state.amount === 'string' || typeof state.amount === 'number') {
    parts.push(formatCurrency(String(state.amount), currency));
  }
  if (typeof state.splitType === 'string') {
    parts.push(`${state.splitType} split`);
  }
  return parts.length > 0 ? parts.join(' • ') : null;
}

export function ExpenseAuditDialog({
  expenseId,
  onOpenChange,
  currency,
  members,
}: ExpenseAuditDialogProps) {
  const { data: detail, isLoading } = useExpenseDetail(expenseId);

  const memberNameById = (userId: string, fallbackName?: string) => {
    if (fallbackName) return fallbackName;
    return members.find((m) => m.userId === userId)?.user.name ?? `User ${userId.slice(0, 8)}`;
  };

  return (
    <Dialog open={Boolean(expenseId)} onOpenChange={onOpenChange}>
      <DialogContent className="sm:max-w-xl">
        <DialogHeader>
          <div className="mb-1 flex h-10 w-10 items-center justify-center rounded-xl bg-emerald-50 text-emerald-600">
            <FileClock className="h-5 w-5" />
          </div>
          <DialogTitle>Expense Details & Audit Trail</DialogTitle>
          <DialogDescription>
            Authoritative split breakdown and immutable audit history.
          </DialogDescription>
        </DialogHeader>

        {isLoading ? (
          <div className="flex items-center justify-center gap-2 py-12 text-sm text-slate-500">
            <Loader2 className="h-5 w-5 animate-spin text-emerald-600" />
            Loading expense ledger...
          </div>
        ) : !detail ? (
          <p className="py-8 text-center text-sm text-slate-500">
            Could not load expense details.
          </p>
        ) : (
          <div className="space-y-5">
            {/* Summary Banner */}
            <div className="rounded-xl border border-slate-200 bg-slate-50/80 p-4">
              <div className="flex flex-wrap items-start justify-between gap-2">
                <div>
                  <div className="flex items-center gap-2">
                    <ReceiptText className="h-4 w-4 text-emerald-600" />
                    <h4 className="text-base font-semibold text-slate-900">
                      {detail.description}
                    </h4>
                    {detail.deletedAt && <Badge variant="negative">Deleted</Badge>}
                  </div>
                  <p className="mt-1 text-xs text-slate-500">
                    Paid by{' '}
                    <span className="font-medium text-slate-800">
                      {memberNameById(detail.paidBy, detail.paidByUser?.name)}
                    </span>{' '}
                    • {formatDateTime(detail.createdAt)}
                  </p>
                </div>
                <div className="text-right">
                  <p className="text-lg font-bold tabular-nums text-slate-900">
                    {formatCurrency(detail.amount, currency)}
                  </p>
                  <Badge variant="outline" className="mt-1 text-[11px]">
                    {detail.splitType} SPLIT
                  </Badge>
                </div>
              </div>

              <Separator className="my-3" />

              <div className="space-y-1.5">
                <p className="text-xs font-semibold uppercase tracking-wider text-slate-400">
                  Participant Shares
                </p>
                <div className="grid gap-1.5 sm:grid-cols-2">
                  {detail.splits.map((s) => (
                    <div
                      key={s.id ?? s.userId}
                      className="flex items-center justify-between rounded-lg bg-white px-3 py-1.5 text-xs shadow-2xs"
                    >
                      <span className="truncate font-medium text-slate-700">
                        {memberNameById(s.userId, s.user?.name)}
                      </span>
                      <span className="font-semibold tabular-nums text-slate-900">
                        {formatCurrency(s.amountOwed, currency)}
                        {s.percentage !== null && s.percentage !== undefined && (
                          <span className="ml-1 font-normal text-slate-400">
                            ({s.percentage}%)
                          </span>
                        )}
                      </span>
                    </div>
                  ))}
                </div>
              </div>
            </div>

            {/* Audit Trail */}
            <div className="space-y-2.5">
              <div className="flex items-center gap-2">
                <History className="h-4 w-4 text-slate-500" />
                <h5 className="text-sm font-semibold text-slate-900">
                  Audit History ({detail.auditLogs?.length ?? 0})
                </h5>
              </div>

              {!detail.auditLogs || detail.auditLogs.length === 0 ? (
                <p className="rounded-xl border border-dashed border-slate-200 py-6 text-center text-xs text-slate-500">
                  No audit entries recorded for this expense.
                </p>
              ) : (
                <div className="max-h-60 space-y-2.5 overflow-y-auto pr-1">
                  {detail.auditLogs.map((log) => {
                    const prevSummary = summarizeStateSnapshot(log.previousState, currency);
                    const nextSummary = summarizeStateSnapshot(log.newState, currency);
                    const badgeVariant =
                      log.action === 'CREATE'
                        ? 'positive'
                        : log.action === 'DELETE'
                          ? 'negative'
                          : 'warning';

                    return (
                      <div
                        key={log.id}
                        className="rounded-xl border border-slate-200 bg-white p-3 text-xs shadow-2xs"
                      >
                        <div className="flex flex-wrap items-center justify-between gap-2">
                          <div className="flex items-center gap-2">
                            <Badge variant={badgeVariant}>{log.action}</Badge>
                            <span className="font-semibold text-slate-800">
                              {getAuditActorLabel(log, members)}
                            </span>
                          </div>
                          <span className="text-slate-400">{formatDateTime(log.createdAt)}</span>
                        </div>

                        {(prevSummary || nextSummary) && (
                          <div className="mt-2 space-y-1 rounded-lg bg-slate-50 p-2 text-[11px] text-slate-600">
                            {prevSummary && (
                              <p>
                                <span className="font-semibold text-slate-500">Before:</span>{' '}
                                {prevSummary}
                              </p>
                            )}
                            {nextSummary && (
                              <p>
                                <span className="font-semibold text-slate-700">After:</span>{' '}
                                {nextSummary}
                              </p>
                            )}
                          </div>
                        )}
                      </div>
                    );
                  })}
                </div>
              )}
            </div>
          </div>
        )}
      </DialogContent>
    </Dialog>
  );
}
