'use client';

import { zodResolver } from '@hookform/resolvers/zod';
import { FolderPlus, Loader2 } from 'lucide-react';
import { useRouter } from 'next/navigation';
import React from 'react';
import { useForm } from 'react-hook-form';
import { z } from 'zod';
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
import { useCreateGroup } from '@/hooks/use-splitwise';
import { SUPPORTED_CURRENCIES } from '@/lib/money';
import { useToast } from '@/providers/toast-provider';

const createGroupSchema = z.object({
  name: z
    .string()
    .trim()
    .min(2, 'Group name must be at least 2 characters')
    .max(150, 'Group name cannot exceed 150 characters'),
  currency: z
    .string()
    .trim()
    .length(3, 'Currency must be a 3-letter ISO code')
    .transform((v) => v.toUpperCase()),
});

type CreateGroupFormValues = z.infer<typeof createGroupSchema>;

interface CreateGroupDialogProps {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  navigateOnCreate?: boolean;
}

export function CreateGroupDialog({
  open,
  onOpenChange,
  navigateOnCreate = true,
}: CreateGroupDialogProps) {
  const router = useRouter();
  const toast = useToast();
  const createGroup = useCreateGroup();

  const {
    register,
    handleSubmit,
    reset,
    formState: { errors },
  } = useForm<CreateGroupFormValues>({
    resolver: zodResolver(createGroupSchema),
    defaultValues: {
      name: '',
      currency: 'INR',
    },
  });

  const onSubmit = async (values: CreateGroupFormValues) => {
    try {
      const created = await createGroup.mutateAsync(values);
      toast.success('Group created', `"${created.name}" (${created.currency}) is ready.`);
      reset();
      onOpenChange(false);
      if (navigateOnCreate) {
        router.push(`/groups/${created.id}`);
      }
    } catch (err) {
      toast.error(
        'Could not create group',
        err instanceof Error ? err.message : 'Unexpected error',
      );
    }
  };

  return (
    <Dialog
      open={open}
      onOpenChange={(next) => {
        if (!next) reset();
        onOpenChange(next);
      }}
    >
      <DialogContent className="sm:max-w-md">
        <DialogHeader>
          <div className="mb-1 flex h-10 w-10 items-center justify-center rounded-xl bg-emerald-50 text-emerald-600">
            <FolderPlus className="h-5 w-5" />
          </div>
          <DialogTitle>Create a new group</DialogTitle>
          <DialogDescription>
            Track shared expenses for a trip, flatmates, dinner club, or project in one currency.
          </DialogDescription>
        </DialogHeader>

        <form onSubmit={handleSubmit(onSubmit)} className="space-y-4 pt-1">
          <div className="space-y-1.5">
            <Label htmlFor="group-name">Group name</Label>
            <Input
              id="group-name"
              placeholder="e.g. Goa Trip, Flat 402, Office Lunch"
              autoFocus
              {...register('name')}
            />
            {errors.name && <p className="text-xs text-rose-600">{errors.name.message}</p>}
          </div>

          <div className="space-y-1.5">
            <Label htmlFor="group-currency">Group currency</Label>
            <select
              id="group-currency"
              {...register('currency')}
              className="flex h-10 w-full rounded-lg border border-slate-200 bg-white px-3 py-2 text-sm text-slate-900 shadow-sm focus:border-emerald-500 focus:outline-none focus:ring-2 focus:ring-emerald-500/20"
            >
              {SUPPORTED_CURRENCIES.map((c) => (
                <option key={c.code} value={c.code}>
                  {c.label}
                </option>
              ))}
            </select>
            <p className="text-xs text-slate-500">
              All expenses and settlements in this group use this currency.
            </p>
            {errors.currency && (
              <p className="text-xs text-rose-600">{errors.currency.message}</p>
            )}
          </div>

          <DialogFooter className="pt-2">
            <Button
              type="button"
              variant="outline"
              onClick={() => onOpenChange(false)}
              disabled={createGroup.isPending}
            >
              Cancel
            </Button>
            <Button type="submit" disabled={createGroup.isPending}>
              {createGroup.isPending && <Loader2 className="h-4 w-4 animate-spin" />}
              Create Group
            </Button>
          </DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  );
}
