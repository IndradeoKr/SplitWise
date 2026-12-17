'use client';

import { zodResolver } from '@hookform/resolvers/zod';
import { ArrowRight, HandCoins, Loader2, ShieldCheck } from 'lucide-react';
import React, { useEffect, useMemo, useState } from 'react';
import { useForm } from 'react-hook-form';
import { z } from 'zod';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from '@/components/ui/dialog';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import {
  useCreateSettlement,
  useGroup,
  useGroupBalances,
} from '@/hooks/use-splitwise';
import {
  formatCurrency,
  getCurrencySymbol,
  normalizeDecimalString,
  parseMoneyToMinorUnits,
} from '@/lib/money';
import { generateUuid } from '@/lib/utils';
import { useToast } from '@/providers/toast-provider';
import { GroupMemberDto, GroupSummaryDto, SimplifiedTransferDto } from '@/types/api';

const settlementSchema = z
  .object({
    paidBy: z.string().min(1, 'Select who is paying'),
    paidTo: z.string().min(1, 'Select who is receiving payment'),
    amount: z
      .string()
      .trim()
      .refine((val) => {
        const minor = parseMoneyToMinorUnits(val);
        return minor !== null && minor > 0;
      }, 'Enter a positive amount up to 2 decimal places'),
    note: z.string().max(255, 'Note cannot exceed 255 characters').optional(),
  })
  .refine((data) => data.paidBy !== data.paidTo, {
    message: 'Payer and recipient must be different members',
    path: ['paidTo'],
  });

type SettlementFormValues = z.infer<typeof settlementSchema>;

export interface SettleUpPrefill {
  groupId?: string;
  paidBy?: string;
  paidTo?: string;
  amount?: string;
}

interface SettleUpDialogProps {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  groupId?: string;
  currency?: string;
  members?: GroupMemberDto[];
  availableGroups?: GroupSummaryDto[];
  prefill?: SettleUpPrefill | null;
  currentUserId?: string;
}

export function SettleUpDialog({
  open,
  onOpenChange,
  groupId: fixedGroupId,
  currency: fixedCurrency,
  members: fixedMembers,
  availableGroups,
  prefill,
  currentUserId,
}: SettleUpDialogProps) {
  const toast = useToast();

  const [selectedGroupId, setSelectedGroupId] = useState<string>(
    fixedGroupId ?? prefill?.groupId ?? availableGroups?.[0]?.id ?? '',
  );
  // Client-generated UUID idempotency key regenerated ONLY per dialog open so double-clicks cannot duplicate settlements
  const [idempotencyKey, setIdempotencyKey] = useState<string>(() => generateUuid());

  const activeGroupId = fixedGroupId ?? selectedGroupId;

  const groupQuery = useGroup(activeGroupId, open && !fixedMembers && Boolean(activeGroupId));
  const balancesQuery = useGroupBalances(activeGroupId, open && Boolean(activeGroupId));

  const members = useMemo(
    () => fixedMembers ?? groupQuery.data?.members ?? [],
    [fixedMembers, groupQuery.data?.members],
  );

  const currency = useMemo(() => {
    if (fixedCurrency) return fixedCurrency;
    if (groupQuery.data?.currency) return groupQuery.data.currency;
    const found = availableGroups?.find((g) => g.id === activeGroupId);
    return found?.currency ?? 'INR';
  }, [fixedCurrency, groupQuery.data?.currency, availableGroups, activeGroupId]);

  const createSettlement = useCreateSettlement(activeGroupId);

  const {
    register,
    handleSubmit,
    setValue,
    watch,
    reset,
    formState: { errors },
  } = useForm<SettlementFormValues>({
    resolver: zodResolver(settlementSchema),
    defaultValues: {
      paidBy: '',
      paidTo: '',
      amount: '',
      note: '',
    },
  });

  useEffect(() => {
    if (!open) return;

    setIdempotencyKey(generateUuid());

    const nextGroupId =
      fixedGroupId ?? prefill?.groupId ?? availableGroups?.[0]?.id ?? '';
    setSelectedGroupId(nextGroupId);
  }, [open, fixedGroupId, prefill?.groupId, availableGroups]);

  useEffect(() => {
    if (!open) return;

    const firstMember = members[0]?.userId ?? '';
    const secondMember = members[1]?.userId ?? '';

    const defaultPaidBy =
      prefill?.paidBy ??
      (currentUserId && members.some((m) => m.userId === currentUserId)
        ? currentUserId
        : firstMember);

    const defaultPaidTo =
      prefill?.paidTo ??
      members.find((m) => m.userId !== defaultPaidBy)?.userId ??
      secondMember;

    reset({
      paidBy: defaultPaidBy,
      paidTo: defaultPaidTo,
      amount: prefill?.amount ?? '',
      note: '',
    });
  }, [open, prefill, members, currentUserId, reset]);

  const applySuggestedTransfer = (t: SimplifiedTransferDto) => {
    setValue('paidBy', t.fromUserId, { shouldValidate: true });
    setValue('paidTo', t.toUserId, { shouldValidate: true });
    setValue('amount', t.amount, { shouldValidate: true });
  };

  const watchedPaidBy = watch('paidBy');
  const watchedPaidTo = watch('paidTo');

  const onSubmit = async (values: SettlementFormValues) => {
    if (!activeGroupId) {
      toast.error('Select a group', 'Choose which group this repayment belongs to.');
      return;
    }

    const normalizedAmount = normalizeDecimalString(values.amount);
    if (!normalizedAmount) {
      toast.error('Invalid amount', 'Enter a valid amount with up to 2 decimal places.');
      return;
    }

    try {
      await createSettlement.mutateAsync({
        paidBy: values.paidBy,
        paidTo: values.paidTo,
        amount: normalizedAmount,
        note: values.note?.trim() || undefined,
        idempotencyKey,
      });

      const payerName =
        members.find((m) => m.userId === values.paidBy)?.user.name ?? 'Payer';
      const recipientName =
        members.find((m) => m.userId === values.paidTo)?.user.name ?? 'Recipient';

      toast.success(
        'Settlement recorded',
        `${payerName} paid ${recipientName} ${formatCurrency(normalizedAmount, currency)}.`,
      );
      onOpenChange(false);
    } catch (err) {
      toast.error(
        'Could not record settlement',
        err instanceof Error ? err.message : 'Unexpected error',
      );
    }
  };

  const symbol = getCurrencySymbol(currency);
  const suggestedTransfers = balancesQuery.data?.simplifiedTransfers ?? [];

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="sm:max-w-md">
        <DialogHeader>
          <div className="mb-1 flex h-10 w-10 items-center justify-center rounded-xl bg-emerald-50 text-emerald-600">
            <HandCoins className="h-5 w-5" />
          </div>
          <DialogTitle>Record a settlement</DialogTitle>
          <DialogDescription>
            Record an off-platform repayment (UPI, cash, bank transfer) to settle outstanding group balances.
          </DialogDescription>
        </DialogHeader>

        <form onSubmit={handleSubmit(onSubmit)} className="space-y-4 pt-1">
          {!fixedGroupId && availableGroups && availableGroups.length > 0 && (
            <div className="space-y-1.5">
              <Label htmlFor="settle-group">Group</Label>
              <select
                id="settle-group"
                value={selectedGroupId}
                onChange={(e) => setSelectedGroupId(e.target.value)}
                className="flex h-10 w-full rounded-lg border border-slate-200 bg-white px-3 py-2 text-sm text-slate-900 shadow-sm focus:border-emerald-500 focus:outline-none focus:ring-2 focus:ring-emerald-500/20"
              >
                {availableGroups.map((g) => (
                  <option key={g.id} value={g.id}>
                    {g.name} ({g.currency})
                  </option>
                ))}
              </select>
            </div>
          )}

          {suggestedTransfers.length > 0 && (
            <div className="space-y-1.5 rounded-xl border border-emerald-200/80 bg-emerald-50/50 p-3">
              <p className="text-xs font-semibold text-emerald-900">
                Suggested simplified debts (click to fill)
              </p>
              <div className="flex flex-col gap-1.5">
                {suggestedTransfers.map((t) => {
                  const isSelected =
                    watchedPaidBy === t.fromUserId && watchedPaidTo === t.toUserId;
                  return (
                    <button
                      key={`${t.fromUserId}-${t.toUserId}`}
                      type="button"
                      onClick={() => applySuggestedTransfer(t)}
                      className={`flex items-center justify-between rounded-lg border px-2.5 py-1.5 text-left text-xs transition-colors ${
                        isSelected
                          ? 'border-emerald-500 bg-white font-semibold text-emerald-900 shadow-2xs'
                          : 'border-emerald-100 bg-white/80 text-slate-700 hover:bg-white'
                      }`}
                    >
                      <span className="flex items-center gap-1.5 truncate">
                        <span>{t.fromUserName}</span>
                        <ArrowRight className="h-3 w-3 shrink-0 text-emerald-600" />
                        <span>{t.toUserName}</span>
                      </span>
                      <span className="ml-2 shrink-0 font-bold tabular-nums text-emerald-700">
                        {formatCurrency(t.amount, currency)}
                      </span>
                    </button>
                  );
                })}
              </div>
            </div>
          )}

          <div className="grid gap-3 sm:grid-cols-2">
            <div className="space-y-1.5">
              <Label htmlFor="settle-paidBy">Payer (who paid)</Label>
              <select
                id="settle-paidBy"
                {...register('paidBy')}
                className="flex h-10 w-full rounded-lg border border-slate-200 bg-white px-3 py-2 text-sm text-slate-900 shadow-sm focus:border-emerald-500 focus:outline-none focus:ring-2 focus:ring-emerald-500/20"
              >
                <option value="" disabled>
                  Select payer
                </option>
                {members.map((m) => (
                  <option key={m.userId} value={m.userId}>
                    {m.user.name} {m.userId === currentUserId ? '(You)' : ''}
                  </option>
                ))}
              </select>
              {errors.paidBy && (
                <p className="text-xs text-rose-600">{errors.paidBy.message}</p>
              )}
            </div>

            <div className="space-y-1.5">
              <Label htmlFor="settle-paidTo">Recipient (paid to)</Label>
              <select
                id="settle-paidTo"
                {...register('paidTo')}
                className="flex h-10 w-full rounded-lg border border-slate-200 bg-white px-3 py-2 text-sm text-slate-900 shadow-sm focus:border-emerald-500 focus:outline-none focus:ring-2 focus:ring-emerald-500/20"
              >
                <option value="" disabled>
                  Select recipient
                </option>
                {members.map((m) => (
                  <option key={m.userId} value={m.userId}>
                    {m.user.name} {m.userId === currentUserId ? '(You)' : ''}
                  </option>
                ))}
              </select>
              {errors.paidTo && (
                <p className="text-xs text-rose-600">{errors.paidTo.message}</p>
              )}
            </div>
          </div>

          <div className="space-y-1.5">
            <Label htmlFor="settle-amount">Amount ({currency})</Label>
            <div className="relative">
              <span className="pointer-events-none absolute left-3 top-2.5 text-sm font-medium text-slate-500">
                {symbol}
              </span>
              <Input
                id="settle-amount"
                inputMode="decimal"
                placeholder="0.00"
                className="pl-8 tabular-nums font-semibold"
                {...register('amount')}
              />
            </div>
            {errors.amount && <p className="text-xs text-rose-600">{errors.amount.message}</p>}
          </div>

          <div className="space-y-1.5">
            <Label htmlFor="settle-note">Note (optional)</Label>
            <Input
              id="settle-note"
              placeholder="e.g. UPI transfer, GPay, Cash"
              {...register('note')}
            />
            {errors.note && <p className="text-xs text-rose-600">{errors.note.message}</p>}
          </div>

          <div className="flex items-center justify-between rounded-lg bg-slate-50 px-3 py-2 text-[11px] text-slate-500">
            <span className="inline-flex items-center gap-1.5">
              <ShieldCheck className="h-3.5 w-3.5 text-emerald-600" />
              Idempotency protected against duplicate clicks
            </span>
            <Badge variant="outline" className="font-mono text-[10px]">
              {idempotencyKey.slice(0, 8)}
            </Badge>
          </div>

          <DialogFooter className="pt-1">
            <Button
              type="button"
              variant="outline"
              onClick={() => onOpenChange(false)}
              disabled={createSettlement.isPending}
            >
              Cancel
            </Button>
            <Button
              type="submit"
              disabled={createSettlement.isPending || members.length < 2}
            >
              {createSettlement.isPending && <Loader2 className="h-4 w-4 animate-spin" />}
              Record Settlement
            </Button>
          </DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  );
}
