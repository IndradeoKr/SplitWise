'use client';

import { Bell, Check, CheckCheck, Loader2 } from 'lucide-react';
import Link from 'next/link';
import React, { useState } from 'react';
import { Button } from '@/components/ui/button';
import { Popover, PopoverContent, PopoverTrigger } from '@/components/ui/popover';
import {
  useMarkAllNotificationsRead,
  useMarkNotificationRead,
  useNotifications,
} from '@/hooks/use-splitwise';
import { cn, formatRelativeDate } from '@/lib/utils';
import { NotificationDto } from '@/types/api';

function isNotificationUnread(item: NotificationDto): boolean {
  if (typeof item.isRead === 'boolean') return !item.isRead;
  return !item.readAt;
}

export function NotificationBell() {
  const [open, setOpen] = useState(false);
  const { data, isLoading } = useNotifications(true);
  const markRead = useMarkNotificationRead();
  const markAllRead = useMarkAllNotificationsRead();

  const unreadCount = data?.unreadCount ?? 0;
  const items = data?.items ?? [];

  return (
    <Popover open={open} onOpenChange={setOpen}>
      <PopoverTrigger asChild>
        <button
          type="button"
          className="relative inline-flex h-10 w-10 items-center justify-center rounded-xl border border-slate-200 bg-white text-slate-600 shadow-xs transition-colors hover:bg-slate-50 hover:text-slate-900 focus:outline-none focus:ring-2 focus:ring-emerald-500"
          aria-label="Notifications"
        >
          <Bell className="h-4 w-4" />
          {unreadCount > 0 && (
            <span className="absolute -right-1 -top-1 flex h-5 min-w-5 items-center justify-center rounded-full bg-emerald-600 px-1 text-[10px] font-bold text-white shadow-xs">
              {unreadCount > 99 ? '99+' : unreadCount}
            </span>
          )}
        </button>
      </PopoverTrigger>
      <PopoverContent align="end" className="w-80 p-0 sm:w-96">
        <div className="flex items-center justify-between border-b border-slate-100 px-4 py-3">
          <div>
            <h4 className="text-sm font-semibold text-slate-900">Notifications</h4>
            <p className="text-xs text-slate-500">
              {unreadCount > 0 ? `${unreadCount} unread` : 'All caught up'}
            </p>
          </div>
          {unreadCount > 0 && (
            <Button
              type="button"
              variant="ghost"
              size="sm"
              className="h-8 gap-1.5 text-xs text-emerald-700 hover:bg-emerald-50 hover:text-emerald-800"
              onClick={() => markAllRead.mutate()}
              disabled={markAllRead.isPending}
            >
              {markAllRead.isPending ? (
                <Loader2 className="h-3.5 w-3.5 animate-spin" />
              ) : (
                <CheckCheck className="h-3.5 w-3.5" />
              )}
              Mark all read
            </Button>
          )}
        </div>

        <div className="max-h-80 overflow-y-auto divide-y divide-slate-100">
          {isLoading ? (
            <div className="flex items-center justify-center gap-2 py-8 text-xs text-slate-500">
              <Loader2 className="h-4 w-4 animate-spin text-emerald-600" />
              Loading notifications...
            </div>
          ) : items.length === 0 ? (
            <div className="px-4 py-10 text-center">
              <Bell className="mx-auto mb-2 h-6 w-6 text-slate-300" />
              <p className="text-sm font-medium text-slate-700">No notifications yet</p>
              <p className="mt-0.5 text-xs text-slate-500">
                Expense and settlement updates will appear here.
              </p>
            </div>
          ) : (
            items.map((item) => {
              const unread = isNotificationUnread(item);
              const groupLink =
                item.groupId ??
                (typeof item.metadata?.groupId === 'string' ? item.metadata.groupId : null);

              return (
                <div
                  key={item.id}
                  className={cn(
                    'flex items-start justify-between gap-3 px-4 py-3 transition-colors',
                    unread ? 'bg-emerald-50/50' : 'bg-white hover:bg-slate-50/70',
                  )}
                >
                  <div className="min-w-0 flex-1 space-y-1">
                    <div className="flex items-center gap-2">
                      {unread && (
                        <span className="h-2 w-2 shrink-0 rounded-full bg-emerald-600" />
                      )}
                      {item.title && (
                        <p className="truncate text-xs font-semibold text-slate-900">
                          {item.title}
                        </p>
                      )}
                      <span className="text-[11px] text-slate-400">
                        {formatRelativeDate(item.createdAt)}
                      </span>
                    </div>
                    <p className="text-xs leading-relaxed text-slate-700">{item.message}</p>
                    {groupLink && (
                      <Link
                        href={`/groups/${groupLink}`}
                        onClick={() => {
                          if (unread) markRead.mutate(item.id);
                          setOpen(false);
                        }}
                        className="inline-block text-xs font-medium text-emerald-700 hover:underline"
                      >
                        View group →
                      </Link>
                    )}
                  </div>
                  {unread && (
                    <button
                      type="button"
                      onClick={() => markRead.mutate(item.id)}
                      disabled={markRead.isPending}
                      title="Mark as read"
                      className="mt-0.5 rounded-md p-1 text-slate-400 hover:bg-white hover:text-emerald-700"
                    >
                      <Check className="h-3.5 w-3.5" />
                    </button>
                  )}
                </div>
              );
            })
          )}
        </div>
      </PopoverContent>
    </Popover>
  );
}
