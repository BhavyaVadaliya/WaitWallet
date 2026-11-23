import { createMockSupabase, type MockSupabase } from '@/test-utils/mock-supabase';

let mock: MockSupabase;

jest.mock('@/lib/supabase', () => ({
  getSupabase: () => mock.client,
  storageUrl: (bucket: string, path: string | null) =>
    path ? `https://test/${bucket}/${path}` : null,
}));

import { canSeeResults, castVote, fetchMyVote, retractVote } from '../votes';

const voteResult = {
  request_id: 'req-1',
  buy_votes: 7,
  wait_votes: 3,
  total_votes: 10,
  my_choice: 'buy' as const,
  changed: false,
};

describe('castVote', () => {
  it('goes through the cast_vote RPC, never a direct table write', async () => {
    mock = createMockSupabase({ rpcResults: { cast_vote: { data: [voteResult], error: null } } });

    const result = await castVote('req-1', 'buy', 'It pays for itself.');

    expect(result).toEqual(voteResult);
    expect(mock.rpcCalls).toHaveLength(1);
    expect(mock.rpcCalls[0]!.name).toBe('cast_vote');
    expect(mock.rpcCalls[0]!.args).toEqual({
      p_request_id: 'req-1',
      p_choice: 'buy',
      p_reason: 'It pays for itself.',
    });

    // The critical assertion: no INSERT into public.votes from the
    // client. Voting rules live in the database function.
    expect(mock.tables).not.toContain('votes');
  });

  it('sends a null reason when none is given', async () => {
    mock = createMockSupabase({ rpcResults: { cast_vote: { data: [voteResult], error: null } } });

    await castVote('req-1', 'wait');

    expect(mock.rpcCalls[0]!.args).toMatchObject({ p_reason: null });
  });

  it('surfaces the database error for a self-vote', async () => {
    mock = createMockSupabase({
      rpcResults: {
        cast_vote: {
          data: null,
          error: { code: '42501', message: 'you cannot vote on your own purchase request' },
        },
      },
    });

    await expect(castVote('req-1', 'buy')).rejects.toMatchObject({ code: '42501' });
  });

  it('surfaces the database error when voting has closed', async () => {
    mock = createMockSupabase({
      rpcResults: {
        cast_vote: {
          data: null,
          error: { code: '23514', message: 'voting on this request is closed' },
        },
      },
    });

    await expect(castVote('req-1', 'buy')).rejects.toMatchObject({
      message: expect.stringContaining('closed'),
    });
  });

  it('throws rather than returning undefined when the RPC returns no row', async () => {
    mock = createMockSupabase({ rpcResults: { cast_vote: { data: [], error: null } } });

    await expect(castVote('req-1', 'buy')).rejects.toThrow(/did not go through/i);
  });

  it('reports a changed vote when the server says so', async () => {
    mock = createMockSupabase({
      rpcResults: {
        cast_vote: { data: [{ ...voteResult, changed: true, my_choice: 'wait' }], error: null },
      },
    });

    const result = await castVote('req-1', 'wait');
    expect(result.changed).toBe(true);
    expect(result.my_choice).toBe('wait');
  });
});

describe('retractVote', () => {
  it('calls the retract_vote RPC and returns the new tallies', async () => {
    mock = createMockSupabase({
      rpcResults: {
        retract_vote: { data: [{ buy_votes: 6, wait_votes: 3, total_votes: 9 }], error: null },
      },
    });

    const result = await retractVote('req-1');

    expect(mock.rpcCalls[0]!.name).toBe('retract_vote');
    expect(result.total_votes).toBe(9);
    expect(mock.tables).not.toContain('votes');
  });
});

describe('fetchMyVote', () => {
  it('queries the votes table filtered by request and voter', async () => {
    mock = createMockSupabase({
      tableResults: {
        votes: { data: { request_id: 'req-1', voter_id: 'user-1', choice: 'buy' }, error: null },
      },
    });

    const vote = await fetchMyVote('req-1', 'user-1');

    expect(mock.tables).toContain('votes');
    const filters = mock.callsTo('eq').map((call) => call.args);
    expect(filters).toContainEqual(['request_id', 'req-1']);
    expect(filters).toContainEqual(['voter_id', 'user-1']);
    expect(vote?.choice).toBe('buy');
  });
});

/**
 * Blind voting is a visibility rule, so it is worth testing on its own:
 * getting it wrong leaks the tally to someone who has not voted, which
 * is the entire point of the feature.
 */
describe('canSeeResults', () => {
  it('always shows results when blind voting is off', () => {
    expect(
      canSeeResults({ blindVoting: false, isAuthor: false, hasVoted: false, isClosed: false }),
    ).toBe(true);
  });

  it('hides results from a non-voter while blind voting is on', () => {
    expect(
      canSeeResults({ blindVoting: true, isAuthor: false, hasVoted: false, isClosed: false }),
    ).toBe(false);
  });

  it('reveals results once the viewer has voted', () => {
    expect(
      canSeeResults({ blindVoting: true, isAuthor: false, hasVoted: true, isClosed: false }),
    ).toBe(true);
  });

  it('always shows the author their own results', () => {
    expect(
      canSeeResults({ blindVoting: true, isAuthor: true, hasVoted: false, isClosed: false }),
    ).toBe(true);
  });

  it('reveals results to everyone once voting closes', () => {
    expect(
      canSeeResults({ blindVoting: true, isAuthor: false, hasVoted: false, isClosed: true }),
    ).toBe(true);
  });
});
