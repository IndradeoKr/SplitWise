'use client';

import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import {
  balancesApi,
  expensesApi,
  groupsApi,
  notificationsApi,
  settlementsApi,
  usersApi,
} from '@/lib/api-client';
import {
  AddGroupMemberPayload,
  CreateExpensePayload,
  CreateGroupPayload,
  CreateSettlementPayload,
  UpdateExpensePayload,
} from '@/types/api';

export const queryKeys = {
  myBalances: ['users', 'me', 'balances'] as const,
  mySettlements: ['users', 'me', 'settlements'] as const,
  userSearch: (q: string) => ['users', 'search', q] as const,
  groups: ['groups'] as const,
  group: (groupId: string) => ['groups', groupId] as const,
  groupMembers: (groupId: string) => ['groups', groupId, 'members'] as const,
  groupExpenses: (groupId: string, includeDeleted: boolean) =>
    ['groups', groupId, 'expenses', includeDeleted] as const,
  expenseDetail: (expenseId: string) => ['expenses', expenseId] as const,
  groupBalances: (groupId: string) => ['groups', groupId, 'balances'] as const,
  groupSettlements: (groupId: string) => ['groups', groupId, 'settlements'] as const,
  notifications: ['notifications'] as const,
};

export function useMyBalances(enabled = true) {
  return useQuery({
    queryKey: queryKeys.myBalances,
    queryFn: () => usersApi.getMyBalances(),
    enabled,
  });
}

export function useMySettlements(enabled = true) {
  return useQuery({
    queryKey: queryKeys.mySettlements,
    queryFn: () => usersApi.getMySettlements(),
    enabled,
  });
}

export function useUserSearch(query: string) {
  const trimmed = query.trim();
  return useQuery({
    queryKey: queryKeys.userSearch(trimmed),
    queryFn: () => usersApi.search(trimmed),
    enabled: trimmed.length >= 2,
    staleTime: 10_000,
  });
}

export function useGroups(enabled = true) {
  return useQuery({
    queryKey: queryKeys.groups,
    queryFn: () => groupsApi.list(),
    enabled,
  });
}

export function useGroup(groupId: string, enabled = true) {
  return useQuery({
    queryKey: queryKeys.group(groupId),
    queryFn: () => groupsApi.get(groupId),
    enabled: Boolean(groupId) && enabled,
  });
}

export function useGroupBalances(groupId: string, enabled = true) {
  return useQuery({
    queryKey: queryKeys.groupBalances(groupId),
    queryFn: () => balancesApi.getGroupBalances(groupId),
    enabled: Boolean(groupId) && enabled,
  });
}

export function useGroupExpenses(groupId: string, includeDeleted = false, enabled = true) {
  return useQuery({
    queryKey: queryKeys.groupExpenses(groupId, includeDeleted),
    queryFn: () => expensesApi.list(groupId, includeDeleted),
    enabled: Boolean(groupId) && enabled,
  });
}

export function useExpenseDetail(expenseId: string | null) {
  return useQuery({
    queryKey: queryKeys.expenseDetail(expenseId ?? ''),
    queryFn: () => expensesApi.get(expenseId!),
    enabled: Boolean(expenseId),
  });
}

export function useGroupSettlements(groupId: string, enabled = true) {
  return useQuery({
    queryKey: queryKeys.groupSettlements(groupId),
    queryFn: () => settlementsApi.listByGroup(groupId),
    enabled: Boolean(groupId) && enabled,
  });
}

export function useNotifications(enabled = true) {
  return useQuery({
    queryKey: queryKeys.notifications,
    queryFn: () => notificationsApi.list(),
    enabled,
    refetchInterval: 30_000,
  });
}

export function useCreateGroup() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: (payload: CreateGroupPayload) => groupsApi.create(payload),
    onSuccess: () => {
      void qc.invalidateQueries({ queryKey: queryKeys.groups });
      void qc.invalidateQueries({ queryKey: queryKeys.myBalances });
    },
  });
}

export function useAddGroupMember(groupId: string) {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: (payload: AddGroupMemberPayload) => groupsApi.addMember(groupId, payload),
    onSuccess: () => {
      void qc.invalidateQueries({ queryKey: queryKeys.group(groupId) });
      void qc.invalidateQueries({ queryKey: queryKeys.groupMembers(groupId) });
      void qc.invalidateQueries({ queryKey: queryKeys.groupBalances(groupId) });
      void qc.invalidateQueries({ queryKey: queryKeys.groups });
    },
  });
}

export function useCreateExpense(groupId: string) {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: (payload: CreateExpensePayload) => expensesApi.create(groupId, payload),
    onSuccess: () => {
      void qc.invalidateQueries({ queryKey: ['groups', groupId, 'expenses'] });
      void qc.invalidateQueries({ queryKey: queryKeys.groupBalances(groupId) });
      void qc.invalidateQueries({ queryKey: queryKeys.groups });
      void qc.invalidateQueries({ queryKey: queryKeys.myBalances });
      void qc.invalidateQueries({ queryKey: queryKeys.notifications });
    },
  });
}

export function useUpdateExpense(groupId: string) {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: ({ expenseId, payload }: { expenseId: string; payload: UpdateExpensePayload }) =>
      expensesApi.update(expenseId, payload),
    onSuccess: (updated) => {
      void qc.invalidateQueries({ queryKey: ['groups', groupId, 'expenses'] });
      void qc.invalidateQueries({ queryKey: queryKeys.expenseDetail(updated.id) });
      void qc.invalidateQueries({ queryKey: queryKeys.groupBalances(groupId) });
      void qc.invalidateQueries({ queryKey: queryKeys.groups });
      void qc.invalidateQueries({ queryKey: queryKeys.myBalances });
      void qc.invalidateQueries({ queryKey: queryKeys.notifications });
    },
  });
}

export function useDeleteExpense(groupId: string) {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: (expenseId: string) => expensesApi.remove(expenseId),
    onSuccess: (_, expenseId) => {
      void qc.invalidateQueries({ queryKey: ['groups', groupId, 'expenses'] });
      void qc.invalidateQueries({ queryKey: queryKeys.expenseDetail(expenseId) });
      void qc.invalidateQueries({ queryKey: queryKeys.groupBalances(groupId) });
      void qc.invalidateQueries({ queryKey: queryKeys.groups });
      void qc.invalidateQueries({ queryKey: queryKeys.myBalances });
      void qc.invalidateQueries({ queryKey: queryKeys.notifications });
    },
  });
}

export function useCreateSettlement(groupId: string) {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: (payload: CreateSettlementPayload) => settlementsApi.create(groupId, payload),
    onSuccess: () => {
      void qc.invalidateQueries({ queryKey: queryKeys.groupSettlements(groupId) });
      void qc.invalidateQueries({ queryKey: queryKeys.groupBalances(groupId) });
      void qc.invalidateQueries({ queryKey: queryKeys.groups });
      void qc.invalidateQueries({ queryKey: queryKeys.myBalances });
      void qc.invalidateQueries({ queryKey: queryKeys.mySettlements });
      void qc.invalidateQueries({ queryKey: queryKeys.notifications });
    },
  });
}

export function useMarkNotificationRead() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: (notificationId: string) => notificationsApi.markRead(notificationId),
    onSuccess: () => {
      void qc.invalidateQueries({ queryKey: queryKeys.notifications });
    },
  });
}

export function useMarkAllNotificationsRead() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: () => notificationsApi.markAllRead(),
    onSuccess: () => {
      void qc.invalidateQueries({ queryKey: queryKeys.notifications });
    },
  });
}
