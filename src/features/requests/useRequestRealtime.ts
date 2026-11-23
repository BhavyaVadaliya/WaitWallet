import { useCallback } from 'react';
import { useQueryClient } from '@tanstack/react-query';

import { eqFilter, useRealtime } from '@/lib/realtime';
import { qk } from '@/lib/query-keys';

/**
 * Keep one open request live while somebody is looking at it.
 *
 * Three things can change under the viewer's feet on this screen: the
 * tally, the comments, and whether voting is still open. All three are
 * handled by invalidating the query that owns them rather than by
 * patching the cache - see the note at the top of src/lib/realtime.ts
 * for why.
 *
 * Both tally sources are watched. An ordinary request keeps its counts
 * on the request row; a blind one keeps them in `blind_tallies` while
 * it is open, and Realtime will only deliver those rows to a viewer RLS
 * would let read them anyway (migration 0022). Watching both means the
 * screen does not need to know which kind it is showing.
 */
export function useRequestRealtime(requestId: string | undefined, enabled = true): void {
  const queryClient = useQueryClient();

  const refresh = useCallback(() => {
    if (!requestId) return;
    void queryClient.invalidateQueries({ queryKey: qk.requests.detail(requestId) });
    void queryClient.invalidateQueries({ queryKey: qk.comments.forRequest(requestId) });
    void queryClient.invalidateQueries({ queryKey: qk.votes.forRequest(requestId) });
  }, [queryClient, requestId]);

  useRealtime(
    `request:${requestId}`,
    requestId
      ? [
          { table: 'purchase_requests', event: 'UPDATE', filter: eqFilter('id', requestId) },
          { table: 'blind_tallies', filter: eqFilter('request_id', requestId) },
          { table: 'comments', filter: eqFilter('request_id', requestId) },
        ]
      : [],
    refresh,
    enabled && Boolean(requestId),
  );
}
