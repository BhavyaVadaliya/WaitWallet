import { getSupabase } from '@/lib/supabase';
import type { CastVoteResult, RetractVoteResult, VoteChoice, VoteRow } from '@/types/database';
import type { AuthorSummary } from '@/types/models';

/**
 * Voting always goes through the cast_vote RPC.
 *
 * The client never writes to the votes table directly - there is no RLS
 * policy allowing it. That is deliberate: the RPC is where "you cannot
 * vote on your own request", "voting has closed" and the atomic tally
 * update live. Calling it is the only way those rules can be enforced
 * for every client, including a hand-rolled one.
 */
export async function castVote(
  requestId: string,
  choice: VoteChoice,
  reason?: string | null,
): Promise<CastVoteResult> {
  const { data, error } = await getSupabase().rpc('cast_vote', {
    p_request_id: requestId,
    p_choice: choice,
    p_reason: reason ?? null,
  });

  if (error) throw error;

  // The function returns a single-row table.
  const result = (data as CastVoteResult[] | null)?.[0];
  if (!result) throw new Error('The vote did not go through. Please try again.');
  return result;
}

export async function retractVote(requestId: string): Promise<RetractVoteResult> {
  const { data, error } = await getSupabase().rpc('retract_vote', {
    p_request_id: requestId,
  });

  if (error) throw error;

  const result = (data as RetractVoteResult[] | null)?.[0];
  if (!result) throw new Error('Could not remove your vote. Please try again.');
  return result;
}

/** The viewer's own vote on one request, or null. */
export async function fetchMyVote(requestId: string, userId: string): Promise<VoteRow | null> {
  const { data, error } = await getSupabase()
    .from('votes')
    .select('*')
    .eq('request_id', requestId)
    .eq('voter_id', userId)
    .maybeSingle();

  if (error) throw error;
  return data ?? null;
}

export type VoteWithVoter = VoteRow & { voter: AuthorSummary | null };

/**
 * Vote explanations shown under the results.
 *
 * Only votes that carry a written reason are returned - an unexplained
 * vote adds a row of nothing to the list.
 */
export async function fetchVoteReasons(
  requestId: string,
  choice?: VoteChoice,
): Promise<VoteWithVoter[]> {
  let query = getSupabase()
    .from('votes')
    .select(`*, voter:profiles!votes_voter_id_fkey (id, username, display_name, avatar_url)`)
    .eq('request_id', requestId)
    .not('reason', 'is', null)
    .order('created_at', { ascending: false })
    .limit(50);

  if (choice) query = query.eq('choice', choice);

  const { data, error } = await query;
  if (error) throw error;
  return (data as VoteWithVoter[] | null) ?? [];
}

/** The signed-in user's voting history, for the "My votes" screen. */
export async function fetchMyVotes(userId: string, page = 0, pageSize = 20) {
  const from = page * pageSize;

  const { data, error } = await getSupabase()
    .from('votes')
    .select(
      `
      *,
      request:purchase_requests (
        id, title, price, currency, buy_votes, wait_votes, status, decision,
        closes_at, created_at, blind_voting,
        author:profiles!purchase_requests_author_id_fkey (id, username, display_name, avatar_url),
        category:categories (id, slug, name, emoji, color),
        blindTally:blind_tallies (buy_votes, wait_votes)
      )
    `,
    )
    .eq('voter_id', userId)
    .order('created_at', { ascending: false })
    .range(from, from + pageSize - 1);

  if (error) throw error;

  // These are requests the viewer has voted on, so for a blind request
  // they are entitled to the hidden tally - and RLS will have returned
  // it. Overlay it onto the zeroed public columns. See migration 0022.
  const items = (data ?? [])
    .filter((row) => row.request !== null)
    .map((row) => {
      const request = row.request as (typeof row)['request'] & {
        blindTally?: { buy_votes: number; wait_votes: number } | null;
      };
      if (!request?.blind_voting || !request.blindTally) return row;
      return {
        ...row,
        request: {
          ...request,
          buy_votes: request.blindTally.buy_votes,
          wait_votes: request.blindTally.wait_votes,
        },
      };
    });

  return { items, nextPage: items.length === pageSize ? page + 1 : null };
}

/**
 * Whether the viewer may see the tally yet.
 *
 * Blind voting hides the split until the viewer has voted. The author
 * always sees their own results, and once voting closes the result is
 * public to everyone who can see the request.
 */
export function canSeeResults(params: {
  blindVoting: boolean;
  isAuthor: boolean;
  hasVoted: boolean;
  isClosed: boolean;
}): boolean {
  if (!params.blindVoting) return true;
  return params.isAuthor || params.hasVoted || params.isClosed;
}
