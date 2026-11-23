import { useCallback } from 'react';
import { useQueryClient } from '@tanstack/react-query';

import { eqFilter, useRealtime } from '@/lib/realtime';
import { qk } from '@/lib/query-keys';

/**
 * Live notifications: the unread badge and the list behind it.
 *
 * This is the one subscription that is worth holding open across the
 * whole signed-in session rather than per screen, because the badge is
 * visible from every tab. It is also the cheapest: notifications are
 * written by triggers in ones and twos, not in bursts.
 *
 * The filter matters more than usual here. Without `user_id=eq.<me>`
 * the client would be asking the server for every notification row in
 * the database. RLS would refuse to deliver other people's, so nothing
 * would leak - but the server would still be evaluating every one of
 * them against this subscriber for nothing.
 */
export function useNotificationsRealtime(userId: string | null | undefined): void {
  const queryClient = useQueryClient();

  const refresh = useCallback(() => {
    if (!userId) return;
    void queryClient.invalidateQueries({ queryKey: qk.notifications.unreadCount(userId) });
    void queryClient.invalidateQueries({ queryKey: qk.notifications.list(userId) });
  }, [queryClient, userId]);

  useRealtime(
    `notifications:${userId}`,
    userId
      ? [{ table: 'notifications', event: 'INSERT', filter: eqFilter('user_id', userId) }]
      : [],
    refresh,
    Boolean(userId),
  );
}
