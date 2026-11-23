import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';

import { qk } from '@/lib/query-keys';
import { castVote, fetchMyVote, fetchVoteReasons, retractVote } from '@/services/votes';
import { useUserId } from '@/store/auth';
import type { VoteChoice } from '@/types/database';
import type { Page, RequestWithRelations } from '@/types/models';

export function useMyVote(requestId: string | undefined) {
  const userId = useUserId();

  return useQuery({
    queryKey: qk.votes.mine(requestId ?? 'none'),
    queryFn: () => fetchMyVote(requestId!, userId!),
    enabled: Boolean(requestId && userId),
  });
}

export function useVoteReasons(requestId: string | undefined, choice?: VoteChoice) {
  return useQuery({
    queryKey: [...qk.votes.forRequest(requestId ?? 'none'), choice ?? 'all'],
    queryFn: () => fetchVoteReasons(requestId!, choice),
    enabled: Boolean(requestId),
  });
}

/**
 * Casting a vote.
 *
 * The server returns the authoritative tallies, so there is no
 * optimistic guess at the new counts - we write exactly what the
 * database computed. The UI still feels instant because the RPC is a
 * single round trip and the button shows its own pending state.
 *
 * This matters for correctness: optimistically incrementing would be
 * wrong whenever the user is CHANGING a vote (one side goes down as the
 * other goes up) or when other people voted in between.
 */
export function useCastVote(requestId: string) {
  const queryClient = useQueryClient();

  return useMutation({
    mutationFn: ({ choice, reason }: { choice: VoteChoice; reason?: string | null }) =>
      castVote(requestId, choice, reason),

    onSuccess: (result) => {
      // Patch the detail record with the real numbers.
      queryClient.setQueryData<RequestWithRelations | null>(qk.requests.detail(requestId), (old) =>
        old
          ? {
              ...old,
              buy_votes: result.buy_votes,
              wait_votes: result.wait_votes,
              myVote: result.my_choice,
            }
          : old,
      );

      // And every feed page that happens to contain this request.
      queryClient.setQueriesData<{ pages: Page<RequestWithRelations>[]; pageParams: unknown[] }>(
        { queryKey: qk.requests.all },
        (old) => {
          if (!old?.pages) return old;
          return {
            ...old,
            pages: old.pages.map((page) => ({
              ...page,
              items: page.items.map((item) =>
                item.id === requestId
                  ? {
                      ...item,
                      buy_votes: result.buy_votes,
                      wait_votes: result.wait_votes,
                      myVote: result.my_choice,
                    }
                  : item,
              ),
            })),
          };
        },
      );

      void queryClient.invalidateQueries({ queryKey: qk.votes.mine(requestId) });
      void queryClient.invalidateQueries({ queryKey: qk.votes.forRequest(requestId) });
    },
  });
}

export function useRetractVote(requestId: string) {
  const queryClient = useQueryClient();

  return useMutation({
    mutationFn: () => retractVote(requestId),

    onSuccess: (result) => {
      queryClient.setQueryData<RequestWithRelations | null>(qk.requests.detail(requestId), (old) =>
        old
          ? {
              ...old,
              buy_votes: result.buy_votes,
              wait_votes: result.wait_votes,
              myVote: null,
            }
          : old,
      );

      void queryClient.invalidateQueries({ queryKey: qk.votes.mine(requestId) });
      void queryClient.invalidateQueries({ queryKey: qk.requests.all });
    },
  });
}
