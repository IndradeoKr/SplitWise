'use client';

import { zodResolver } from '@hookform/resolvers/zod';
import {
  AlertTriangle,
  Calculator,
  CheckCircle2,
  Loader2,
  Receipt,
  Sparkles,
} from 'lucide-react';
import React, { useEffect, useMemo, useState } from 'react';
import { useForm } from 'react-hook-form';
import { z } from 'zod';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Checkbox } from '@/components/ui/checkbox';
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
import { useCreateExpense, useUpdateExpense } from '@/hooks/use-splitwise';
import {
  calculateLiveSplitPreview,
  formatBpsToPercentage,
  formatCurrency,
  formatMinorUnitsToDecimal,
  getCurrencySymbol,
  normalizeDecimalString,
  parseMoneyToMinorUnits,
  parsePercentageToBps,
} from '@/lib/money';
import { cn, getInitials } from '@/lib/utils';
import { useToast } from '@/providers/toast-provider';
import {
  CreateExpensePayload,
  ExpenseParticipantInput,
  ExpenseResponseDto,
  GroupMemberDto,
  SplitType,
} from '@/types/api';

const expenseFormSchema = z.object({
  description: z
    .string()
    .trim()
    .min(1, 'Description is required')
    .max(255, 'Description cannot exceed 255 characters'),
  amount: z
    .string()
    .trim()
    .refine((val) => {
      const minor = parseMoneyToMinorUnits(val);
      return minor !== null && minor > 0;
    }, 'Enter a positive amount with up to 2 decimal places (e.g. 900.00)'),
  paidBy: z.string().min(1, 'Select who paid'),
  splitType: z.enum(['EQUAL', 'EXACT', 'PERCENTAGE']),
});

type ExpenseFormValues = z.infer<typeof expenseFormSchema>;

interface ExpenseFormDialogProps {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  groupId: string;
  currency: string;
  members: GroupMemberDto[];
  currentUserId?: string;
  expenseToEdit?: ExpenseResponseDto | null;
}

export function ExpenseFormDialog({
  open,
  onOpenChange,
  groupId,
  currency,
  members,
  currentUserId,
  expenseToEdit,
}: ExpenseFormDialogProps) {
  const toast = useToast();
  const isEditMode = Boolean(expenseToEdit);

  const createExpense = useCreateExpense(groupId);
  const updateExpense = useUpdateExpense(groupId);
  const isSubmitting = createExpense.isPending || updateExpense.isPending;

  const [selectedUserIds, setSelectedUserIds] = useState<string[]>([]);
  const [exactAmounts, setExactAmounts] = useState<Record<string, string>>({});
  const [percentages, setPercentages] = useState<Record<string, string>>({});

  const defaultPayer = useMemo(() => {
    if (expenseToEdit?.paidBy) return expenseToEdit.paidBy;
    if (currentUserId && members.some((m) => m.userId === currentUserId)) {
      return currentUserId;
    }
    return members[0]?.userId ?? '';
  }, [expenseToEdit, currentUserId, members]);

  const {
    register,
    handleSubmit,
    watch,
    setValue,
    reset,
    formState: { errors },
  } = useForm<ExpenseFormValues>({
    resolver: zodResolver(expenseFormSchema),
    defaultValues: {
      description: '',
      amount: '',
      paidBy: defaultPayer,
      splitType: 'EQUAL',
    },
  });

  useEffect(() => {
    if (!open) return;

    if (expenseToEdit) {
      reset({
        description: expenseToEdit.description,
        amount: expenseToEdit.amount,
        paidBy: expenseToEdit.paidBy,
        splitType: expenseToEdit.splitType,
      });

      const splitIds = expenseToEdit.splits.map((s) => s.userId);
      setSelectedUserIds(splitIds.length > 0 ? splitIds : members.map((m) => m.userId));

      const nextExact: Record<string, string> = {};
      const nextPct: Record<string, string> = {};
      for (const s of expenseToEdit.splits) {
        nextExact[s.userId] = s.amountOwed;
        if (s.percentage !== null && s.percentage !== undefined) {
          nextPct[s.userId] = String(s.percentage);
        }
      }
      setExactAmounts(nextExact);
      setPercentages(nextPct);
    } else {
      reset({
        description: '',
        amount: '',
        paidBy: defaultPayer,
        splitType: 'EQUAL',
      });
      setSelectedUserIds(members.map((m) => m.userId));
      setExactAmounts({});
      setPercentages({});
    }
  }, [open, expenseToEdit, members, defaultPayer, reset]);

  const watchedAmount = watch('amount');
  const watchedSplitType = watch('splitType');

  const liveParticipants = useMemo(
    () =>
      selectedUserIds.map((userId) => ({
        userId,
        exactAmount: exactAmounts[userId] ?? '',
        percentage: percentages[userId] ?? '',
      })),
    [selectedUserIds, exactAmounts, percentages],
  );

  const preview = useMemo(
    () =>
      calculateLiveSplitPreview(
        watchedAmount || '',
        watchedSplitType,
        liveParticipants,
        currency,
      ),
    [watchedAmount, watchedSplitType, liveParticipants, currency],
  );

  const toggleParticipant = (userId: string) => {
    setSelectedUserIds((prev) =>
      prev.includes(userId) ? prev.filter((id) => id !== userId) : [...prev, userId],
    );
  };

  const selectAllMembers = () => {
    if (selectedUserIds.length === members.length) {
      setSelectedUserIds([]);
    } else {
      setSelectedUserIds(members.map((m) => m.userId));
    }
  };

  const autoFillSplitValues = () => {
    const n = selectedUserIds.length;
    if (n === 0) return;

    const sorted = [...selectedUserIds].sort((a, b) => (a < b ? -1 : a > b ? 1 : 0));

    if (watchedSplitType === 'EXACT') {
      const totalMinor = parseMoneyToMinorUnits(watchedAmount);
      if (!totalMinor || totalMinor <= 0) {
        toast.info('Enter total amount first', 'Type the expense total to distribute shares.');
        return;
      }
      const base = Math.floor(totalMinor / n);
      const rem = totalMinor % n;
      const next: Record<string, string> = { ...exactAmounts };
      sorted.forEach((uid, idx) => {
        next[uid] = formatMinorUnitsToDecimal(idx < rem ? base + 1 : base);
      });
      setExactAmounts(next);
    } else if (watchedSplitType === 'PERCENTAGE') {
      const baseBps = Math.floor(10000 / n);
      const remBps = 10000 % n;
      const next: Record<string, string> = { ...percentages };
      sorted.forEach((uid, idx) => {
        next[uid] = formatBpsToPercentage(idx < remBps ? baseBps + 1 : baseBps);
      });
      setPercentages(next);
    }
  };

  const onSubmit = async (values: ExpenseFormValues) => {
    if (selectedUserIds.length === 0) {
      toast.error('Select participants', 'At least one group member must share this expense.');
      return;
    }

    if (!preview.isBalanced) {
      toast.error(
        'Split does not match total',
        preview.validationMessage ?? 'Verify individual participant shares.',
      );
      return;
    }

    const normalizedTotal = normalizeDecimalString(values.amount);
    if (!normalizedTotal) {
      toast.error('Invalid amount', 'Enter a valid amount up to 2 decimal places.');
      return;
    }

    const participants: ExpenseParticipantInput[] = selectedUserIds.map((userId) => {
      if (values.splitType === 'EXACT') {
        const norm = normalizeDecimalString(exactAmounts[userId] ?? '0.00') ?? '0.00';
        return { userId, amount: norm };
      }
      if (values.splitType === 'PERCENTAGE') {
        const bps = parsePercentageToBps(percentages[userId] ?? '0') ?? 0;
        return { userId, percentage: Number(formatBpsToPercentage(bps)) };
      }
      return { userId };
    });

    const payload: CreateExpensePayload = {
      description: values.description.trim(),
      amount: normalizedTotal,
      paidBy: values.paidBy,
      splitType: values.splitType,
      participants,
    };

    try {
      if (isEditMode && expenseToEdit) {
        await updateExpense.mutateAsync({
          expenseId: expenseToEdit.id,
          payload,
        });
        toast.success(
          'Expense updated',
          `"${payload.description}" (${formatCurrency(payload.amount, currency)}) saved with audit trail.`,
        );
      } else {
        await createExpense.mutateAsync(payload);
        toast.success(
          'Expense added',
          `"${payload.description}" (${formatCurrency(payload.amount, currency)}) recorded.`,
        );
      }
      onOpenChange(false);
    } catch (err) {
      toast.error(
        isEditMode ? 'Failed to update expense' : 'Failed to create expense',
        err instanceof Error ? err.message : 'Unexpected error',
      );
    }
  };

  const symbol = getCurrencySymbol(currency);

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="sm:max-w-xl">
        <DialogHeader>
          <div className="mb-1 flex h-10 w-10 items-center justify-center rounded-xl bg-emerald-50 text-emerald-600">
            <Receipt className="h-5 w-5" />
          </div>
          <DialogTitle>{isEditMode ? 'Edit expense' : 'Add an expense'}</DialogTitle>
          <DialogDescription>
            {isEditMode
              ? 'Update description, amount, payer, or split breakdown. Changes are recorded in the expense audit log.'
              : 'Splits are calculated in exact integer minor units (paise/cents) with deterministic rounding.'}
          </DialogDescription>
        </DialogHeader>

        <form onSubmit={handleSubmit(onSubmit)} className="space-y-5 pt-1">
          <div className="grid gap-4 sm:grid-cols-2">
            <div className="space-y-1.5 sm:col-span-2">
              <Label htmlFor="exp-description">Description</Label>
              <Input
                id="exp-description"
                placeholder="e.g. Beach Shack Dinner, Cab to Airport"
                {...register('description')}
              />
              {errors.description && (
                <p className="text-xs text-rose-600">{errors.description.message}</p>
              )}
            </div>

            <div className="space-y-1.5">
              <Label htmlFor="exp-amount">Total amount ({currency})</Label>
              <div className="relative">
                <span className="pointer-events-none absolute left-3 top-2.5 text-sm font-medium text-slate-500">
                  {symbol}
                </span>
                <Input
                  id="exp-amount"
                  inputMode="decimal"
                  placeholder="0.00"
                  className="pl-8 tabular-nums font-medium"
                  {...register('amount')}
                />
              </div>
              {errors.amount && <p className="text-xs text-rose-600">{errors.amount.message}</p>}
            </div>

            <div className="space-y-1.5">
              <Label htmlFor="exp-paidBy">Paid by</Label>
              <select
                id="exp-paidBy"
                {...register('paidBy')}
                className="flex h-10 w-full rounded-lg border border-slate-200 bg-white px-3 py-2 text-sm text-slate-900 shadow-sm focus:border-emerald-500 focus:outline-none focus:ring-2 focus:ring-emerald-500/20"
              >
                {members.map((m) => (
                  <option key={m.userId} value={m.userId}>
                    {m.user.name} {m.userId === currentUserId ? '(You)' : ''}
                  </option>
                ))}
              </select>
              {errors.paidBy && <p className="text-xs text-rose-600">{errors.paidBy.message}</p>}
            </div>
          </div>

          {/* Split Type Selector */}
          <div className="space-y-2">
            <div className="flex items-center justify-between">
              <Label>Split method</Label>
              {(watchedSplitType === 'EXACT' || watchedSplitType === 'PERCENTAGE') && (
                <button
                  type="button"
                  onClick={autoFillSplitValues}
                  className="inline-flex items-center gap-1 text-xs font-medium text-emerald-700 hover:text-emerald-800 hover:underline"
                >
                  <Sparkles className="h-3.5 w-3.5" />
                  Auto-distribute evenly
                </button>
              )}
            </div>
            <div className="grid grid-cols-3 gap-2 rounded-xl bg-slate-100 p-1">
              {(
                [
                  { value: 'EQUAL', label: 'Equal (=)' },
                  { value: 'EXACT', label: `Exact (${symbol.trim()})` },
                  { value: 'PERCENTAGE', label: 'Percentage (%)' },
                ] as Array<{ value: SplitType; label: string }>
              ).map((option) => {
                const active = watchedSplitType === option.value;
                return (
                  <button
                    key={option.value}
                    type="button"
                    onClick={() =>
                      setValue('splitType', option.value, { shouldValidate: true })
                    }
                    className={cn(
                      'rounded-lg px-3 py-2 text-xs font-semibold transition-all sm:text-sm',
                      active
                        ? 'bg-white text-emerald-800 shadow-xs'
                        : 'text-slate-600 hover:text-slate-900',
                    )}
                  >
                    {option.label}
                  </button>
                );
              })}
            </div>
          </div>

          {/* Participants & Live Per-User Split Preview */}
          <div className="space-y-2.5">
            <div className="flex items-center justify-between">
              <Label>
                Participants ({selectedUserIds.length} of {members.length})
              </Label>
              <button
                type="button"
                onClick={selectAllMembers}
                className="text-xs font-medium text-slate-600 hover:text-emerald-700"
              >
                {selectedUserIds.length === members.length ? 'Deselect all' : 'Select all'}
              </button>
            </div>

            <div className="max-h-64 divide-y divide-slate-100 overflow-y-auto rounded-xl border border-slate-200 bg-white">
              {members.map((member) => {
                const checked = selectedUserIds.includes(member.userId);
                const share = preview.sharesByUserId[member.userId];

                return (
                  <div
                    key={member.userId}
                    className={cn(
                      'flex flex-wrap items-center justify-between gap-3 px-3.5 py-2.5 transition-colors',
                      checked ? 'bg-white' : 'bg-slate-50/70 opacity-65',
                    )}
                  >
                    <label className="flex min-w-0 flex-1 cursor-pointer items-center gap-3">
                      <Checkbox
                        checked={checked}
                        onCheckedChange={() => toggleParticipant(member.userId)}
                      />
                      <div className="flex h-8 w-8 shrink-0 items-center justify-center rounded-full bg-emerald-100 text-xs font-semibold text-emerald-800">
                        {getInitials(member.user.name)}
                      </div>
                      <div className="min-w-0">
                        <p className="truncate text-sm font-medium text-slate-900">
                          {member.user.name}{' '}
                          {member.userId === currentUserId && (
                            <span className="text-xs font-normal text-slate-500">(You)</span>
                          )}
                        </p>
                        <p className="truncate text-xs text-slate-500">{member.user.email}</p>
                      </div>
                    </label>

                    {checked && (
                      <div className="flex items-center gap-2.5">
                        {watchedSplitType === 'EQUAL' && (
                          <Badge variant="secondary" className="tabular-nums font-semibold">
                            {share && preview.isValidTotal
                              ? formatCurrency(share.amountFormatted, currency)
                              : `${symbol}0.00`}
                          </Badge>
                        )}

                        {watchedSplitType === 'EXACT' && (
                          <div className="relative w-32">
                            <span className="pointer-events-none absolute left-2.5 top-2 text-xs text-slate-400">
                              {symbol}
                            </span>
                            <Input
                              inputMode="decimal"
                              placeholder="0.00"
                              value={exactAmounts[member.userId] ?? ''}
                              onChange={(e) =>
                                setExactAmounts((prev) => ({
                                  ...prev,
                                  [member.userId]: e.target.value,
                                }))
                              }
                              className="h-8 pl-7 text-right text-xs tabular-nums"
                            />
                          </div>
                        )}

                        {watchedSplitType === 'PERCENTAGE' && (
                          <div className="flex items-center gap-2">
                            <span className="text-xs font-medium tabular-nums text-slate-500">
                              {share && preview.isValidTotal
                                ? formatCurrency(share.amountFormatted, currency)
                                : `${symbol}0.00`}
                            </span>
                            <div className="relative w-24">
                              <Input
                                inputMode="decimal"
                                placeholder="0.00"
                                value={percentages[member.userId] ?? ''}
                                onChange={(e) =>
                                  setPercentages((prev) => ({
                                    ...prev,
                                    [member.userId]: e.target.value,
                                  }))
                                }
                                className="h-8 pr-6 text-right text-xs tabular-nums"
                              />
                              <span className="pointer-events-none absolute right-2.5 top-2 text-xs text-slate-400">
                                %
                              </span>
                            </div>
                          </div>
                        )}
                      </div>
                    )}
                  </div>
                );
              })}
            </div>
          </div>

          {/* Live Integer-Paise Validation Banner */}
          <div
            className={cn(
              'flex items-start gap-2.5 rounded-xl border px-3.5 py-2.5 text-xs',
              preview.isBalanced
                ? 'border-emerald-200 bg-emerald-50/70 text-emerald-900'
                : 'border-amber-200 bg-amber-50/80 text-amber-900',
            )}
          >
            {preview.isBalanced ? (
              <CheckCircle2 className="mt-0.5 h-4 w-4 shrink-0 text-emerald-600" />
            ) : (
              <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0 text-amber-600" />
            )}
            <div className="flex-1 space-y-0.5">
              <div className="flex flex-wrap items-center justify-between gap-2 font-semibold">
                <span className="inline-flex items-center gap-1.5">
                  <Calculator className="h-3.5 w-3.5" />
                  Live Integer-Paise Split Summary
                </span>
                <span className="tabular-nums">
                  Allocated:{' '}
                  {formatCurrency(formatMinorUnitsToDecimal(preview.allocatedMinor), currency)} /{' '}
                  {formatCurrency(formatMinorUnitsToDecimal(preview.totalMinor), currency)}
                  {watchedSplitType === 'PERCENTAGE' &&
                    ` (${formatBpsToPercentage(preview.allocatedBps)}% / 100.00%)`}
                </span>
              </div>
              <p className="text-[11px] leading-relaxed opacity-90">
                {preview.isBalanced
                  ? `Exact match across ${selectedUserIds.length} participant${selectedUserIds.length === 1 ? '' : 's'} — ready to save.`
                  : preview.validationMessage}
              </p>
            </div>
          </div>

          <DialogFooter>
            <Button
              type="button"
              variant="outline"
              onClick={() => onOpenChange(false)}
              disabled={isSubmitting}
            >
              Cancel
            </Button>
            <Button type="submit" disabled={isSubmitting || !preview.isBalanced}>
              {isSubmitting && <Loader2 className="h-4 w-4 animate-spin" />}
              {isEditMode ? 'Save Changes' : 'Save Expense'}
            </Button>
          </DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  );
}
