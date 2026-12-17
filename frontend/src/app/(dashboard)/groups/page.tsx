'use client';

import { ArrowRight, FolderPlus, Loader2, Search, Users } from 'lucide-react';
import Link from 'next/link';
import React, { useMemo, useState } from 'react';
import { CreateGroupDialog } from '@/components/groups/create-group-dialog';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Card, CardContent } from '@/components/ui/card';
import { Input } from '@/components/ui/input';
import { useGroups } from '@/hooks/use-splitwise';
import { formatCurrency, parseMoneyToMinorUnits } from '@/lib/money';
import { formatRelativeDate } from '@/lib/utils';

export default function GroupsPage() {
  const { data: groups, isLoading } = useGroups(true);
  const [search, setSearch] = useState('');
  const [createOpen, setCreateOpen] = useState(false);

  const filteredGroups = useMemo(() => {
    const list = groups ?? [];
    const q = search.trim().toLowerCase();
    if (!q) return list;
    return list.filter(
      (g) =>
        g.name.toLowerCase().includes(q) || g.currency.toLowerCase().includes(q),
    );
  }, [groups, search]);

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-4">
        <div>
          <h1 className="text-2xl font-bold tracking-tight text-slate-900 sm:text-3xl">
            Groups
          </h1>
          <p className="mt-1 text-sm text-slate-500">
            Manage trip, household, and team expense ledgers.
          </p>
        </div>

        <Button type="button" onClick={() => setCreateOpen(true)}>
          <FolderPlus className="h-4 w-4" />
          Create Group
        </Button>
      </div>

      {/* Filter Bar */}
      {(groups?.length ?? 0) > 0 && (
        <div className="relative max-w-sm">
          <Search className="pointer-events-none absolute left-3 top-3 h-4 w-4 text-slate-400" />
          <Input
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            placeholder="Filter groups by name or currency..."
            className="pl-9"
          />
        </div>
      )}

      {isLoading ? (
        <div className="flex items-center justify-center gap-2 rounded-2xl border border-slate-200 bg-white py-16 text-sm text-slate-500">
          <Loader2 className="h-5 w-5 animate-spin text-emerald-600" />
          Loading your groups...
        </div>
      ) : filteredGroups.length === 0 ? (
        <Card className="border-dashed">
          <CardContent className="flex flex-col items-center justify-center py-16 text-center">
            <div className="mb-3 flex h-12 w-12 items-center justify-center rounded-2xl bg-emerald-50 text-emerald-600">
              <Users className="h-6 w-6" />
            </div>
            <h3 className="text-base font-semibold text-slate-900">
              {search.trim() ? 'No matching groups' : 'Create your first expense group'}
            </h3>
            <p className="mt-1 max-w-sm text-xs leading-relaxed text-slate-500">
              {search.trim()
                ? 'Try clearing your search filter or create a new group.'
                : 'Groups keep shared bills, participant splits, and repayments neatly isolated in a single currency.'}
            </p>
            {!search.trim() && (
              <Button
                type="button"
                className="mt-5"
                onClick={() => setCreateOpen(true)}
              >
                <FolderPlus className="h-4 w-4" />
                Create Group
              </Button>
            )}
          </CardContent>
        </Card>
      ) : (
        <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
          {filteredGroups.map((group) => {
            const netMinor = parseMoneyToMinorUnits(group.myNetBalance) ?? 0;

            return (
              <Link key={group.id} href={`/groups/${group.id}`} className="group block">
                <Card className="h-full transition-all duration-150 group-hover:-translate-y-0.5 group-hover:border-emerald-300 group-hover:shadow-md">
                  <CardContent className="flex h-full flex-col justify-between p-5">
                    <div>
                      <div className="flex items-start justify-between gap-2">
                        <div className="flex h-10 w-10 items-center justify-center rounded-xl bg-emerald-50 text-emerald-700 font-bold text-sm">
                          {group.currency}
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
                          {netMinor > 0
                            ? `You are owed ${formatCurrency(group.myNetBalance, group.currency)}`
                            : netMinor < 0
                              ? `You owe ${formatCurrency(String(group.myNetBalance).replace('-', ''), group.currency)}`
                              : 'Settled up'}
                        </Badge>
                      </div>

                      <h3 className="mt-4 truncate text-lg font-bold text-slate-900 group-hover:text-emerald-700">
                        {group.name}
                      </h3>
                      <p className="mt-1 text-xs text-slate-500">
                        {group.memberCount}{' '}
                        {group.memberCount === 1 ? 'member' : 'members'} • Created{' '}
                        {formatRelativeDate(group.createdAt)}
                      </p>
                    </div>

                    <div className="mt-5 flex items-center justify-between border-t border-slate-100 pt-3 text-xs font-semibold text-emerald-700">
                      <span>Open workspace</span>
                      <ArrowRight className="h-4 w-4 transition-transform group-hover:translate-x-1" />
                    </div>
                  </CardContent>
                </Card>
              </Link>
            );
          })}
        </div>
      )}

      <CreateGroupDialog open={createOpen} onOpenChange={setCreateOpen} />
    </div>
  );
}
