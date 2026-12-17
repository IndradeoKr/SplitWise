'use client';

import { zodResolver } from '@hookform/resolvers/zod';
import { Check, Loader2, Mail, Search, UserPlus } from 'lucide-react';
import React, { useMemo, useState } from 'react';
import { useForm } from 'react-hook-form';
import { z } from 'zod';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle,
} from '@/components/ui/dialog';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { Separator } from '@/components/ui/separator';
import { useAddGroupMember, useUserSearch } from '@/hooks/use-splitwise';
import { getInitials } from '@/lib/utils';
import { useToast } from '@/providers/toast-provider';
import { GroupMemberDto, UserDto } from '@/types/api';

const emailSchema = z.object({
  email: z.string().trim().email('Enter a valid registered email address'),
});

type EmailFormValues = z.infer<typeof emailSchema>;

interface AddMemberDialogProps {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  groupId: string;
  groupName: string;
  existingMembers: GroupMemberDto[];
}

export function AddMemberDialog({
  open,
  onOpenChange,
  groupId,
  groupName,
  existingMembers,
}: AddMemberDialogProps) {
  const toast = useToast();
  const [searchQuery, setSearchQuery] = useState('');
  const [addingUserId, setAddingUserId] = useState<string | null>(null);

  const searchResults = useUserSearch(searchQuery);
  const addMember = useAddGroupMember(groupId);

  const existingUserIds = useMemo(
    () => new Set(existingMembers.map((m) => m.userId)),
    [existingMembers],
  );

  const {
    register,
    handleSubmit,
    reset,
    formState: { errors },
  } = useForm<EmailFormValues>({
    resolver: zodResolver(emailSchema),
    defaultValues: { email: '' },
  });

  const handleAddByUser = async (user: UserDto) => {
    setAddingUserId(user.id);
    try {
      await addMember.mutateAsync({ userId: user.id });
      toast.success('Member added', `${user.name} joined "${groupName}".`);
      setSearchQuery('');
    } catch (err) {
      toast.error('Failed to add member', err instanceof Error ? err.message : 'Unexpected error');
    } finally {
      setAddingUserId(null);
    }
  };

  const onEmailSubmit = async (values: EmailFormValues) => {
    try {
      const added = await addMember.mutateAsync({ email: values.email });
      toast.success(
        'Member added',
        `${added.user?.name ?? values.email} joined "${groupName}".`,
      );
      reset();
    } catch (err) {
      toast.error('Failed to add member', err instanceof Error ? err.message : 'Unexpected error');
    }
  };

  return (
    <Dialog
      open={open}
      onOpenChange={(next) => {
        if (!next) {
          setSearchQuery('');
          reset();
        }
        onOpenChange(next);
      }}
    >
      <DialogContent className="sm:max-w-md">
        <DialogHeader>
          <div className="mb-1 flex h-10 w-10 items-center justify-center rounded-xl bg-emerald-50 text-emerald-600">
            <UserPlus className="h-5 w-5" />
          </div>
          <DialogTitle>Add member to {groupName}</DialogTitle>
          <DialogDescription>
            Search registered users by name or email, or enter their email directly.
          </DialogDescription>
        </DialogHeader>

        <div className="space-y-4 pt-1">
          <div className="space-y-2">
            <Label htmlFor="user-search">Search registered users</Label>
            <div className="relative">
              <Search className="pointer-events-none absolute left-3 top-3 h-4 w-4 text-slate-400" />
              <Input
                id="user-search"
                value={searchQuery}
                onChange={(e) => setSearchQuery(e.target.value)}
                placeholder="Type at least 2 characters (name or email)..."
                className="pl-9"
              />
            </div>

            {searchQuery.trim().length >= 2 && (
              <div className="max-h-52 overflow-y-auto rounded-xl border border-slate-200 bg-slate-50/70 p-1.5">
                {searchResults.isLoading ? (
                  <div className="flex items-center justify-center gap-2 py-6 text-xs text-slate-500">
                    <Loader2 className="h-4 w-4 animate-spin text-emerald-600" />
                    Searching users...
                  </div>
                ) : searchResults.data && searchResults.data.length > 0 ? (
                  <div className="space-y-1">
                    {searchResults.data.map((u) => {
                      const isMember = existingUserIds.has(u.id);
                      const isAdding = addingUserId === u.id;
                      return (
                        <div
                          key={u.id}
                          className="flex items-center justify-between gap-3 rounded-lg bg-white px-3 py-2 shadow-xs"
                        >
                          <div className="flex min-w-0 items-center gap-2.5">
                            <div className="flex h-8 w-8 shrink-0 items-center justify-center rounded-full bg-emerald-100 text-xs font-semibold text-emerald-800">
                              {getInitials(u.name)}
                            </div>
                            <div className="min-w-0">
                              <p className="truncate text-sm font-medium text-slate-900">
                                {u.name}
                              </p>
                              <p className="truncate text-xs text-slate-500">{u.email}</p>
                            </div>
                          </div>
                          {isMember ? (
                            <Badge variant="secondary" className="shrink-0 gap-1">
                              <Check className="h-3 w-3" /> Member
                            </Badge>
                          ) : (
                            <Button
                              type="button"
                              size="sm"
                              onClick={() => handleAddByUser(u)}
                              disabled={addMember.isPending}
                            >
                              {isAdding ? (
                                <Loader2 className="h-3.5 w-3.5 animate-spin" />
                              ) : (
                                'Add'
                              )}
                            </Button>
                          )}
                        </div>
                      );
                    })}
                  </div>
                ) : (
                  <p className="py-5 text-center text-xs text-slate-500">
                    No matching registered users found.
                  </p>
                )}
              </div>
            )}
          </div>

          <div className="relative flex items-center py-1">
            <Separator className="flex-1" />
            <span className="px-3 text-xs font-medium uppercase tracking-wider text-slate-400">
              Or add by email
            </span>
            <Separator className="flex-1" />
          </div>

          <form onSubmit={handleSubmit(onEmailSubmit)} className="space-y-3">
            <div className="space-y-1.5">
              <Label htmlFor="direct-email">Exact user email</Label>
              <div className="flex gap-2">
                <div className="relative flex-1">
                  <Mail className="pointer-events-none absolute left-3 top-3 h-4 w-4 text-slate-400" />
                  <Input
                    id="direct-email"
                    type="email"
                    placeholder="friend@example.com"
                    className="pl-9"
                    {...register('email')}
                  />
                </div>
                <Button type="submit" disabled={addMember.isPending}>
                  {addMember.isPending && !addingUserId ? (
                    <Loader2 className="h-4 w-4 animate-spin" />
                  ) : (
                    'Invite'
                  )}
                </Button>
              </div>
              {errors.email && <p className="text-xs text-rose-600">{errors.email.message}</p>}
            </div>
          </form>
        </div>
      </DialogContent>
    </Dialog>
  );
}
