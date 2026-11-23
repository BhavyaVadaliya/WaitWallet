import { createMockSupabase, type MockSupabase } from '@/test-utils/mock-supabase';

let mock: MockSupabase;

jest.mock('@/lib/supabase', () => ({
  getSupabase: () => mock.client,
  storageUrl: (bucket: string, path: string | null) =>
    path ? `https://test/${bucket}/${path}` : null,
}));

import { fetchRequestById } from '../requests';
import { canSeeResults } from '../votes';

/**
 * Blind voting, from the client's side.
 *
 * The rule itself lives in the database (migration 0022): while a
 * blind request is open, its public tally columns are held at zero and
 * the real numbers sit in `blind_tallies`, which RLS reveals only to
 * the author, to people who have already voted, and once voting has
 * closed.
 *
 * So the client's whole job is: if a tally row came back, use it. It
 * must not re-derive who is allowed to see what - that would be a
 * second copy of the rule, and the copy an attacker can edit.
 */
function row(overrides: Record<string, unknown> = {}) {
  return {
    id: 'req-1',
    author_id: 'author-1',
    title: 'Headphones',
    price: 279,
    currency: 'GBP',
    blind_voting: true,
    status: 'open',
    buy_votes: 0,
    wait_votes: 0,
    author: null,
    category: null,
    images: [],
    ...overrides,
  };
}

function setup(data: unknown) {
  mock = createMockSupabase({
    tableResults: {
      purchase_requests: { data, error: null },
      votes: { data: [], error: null },
      saved_requests: { data: [], error: null },
    },
    defaultResult: { data: [], error: null },
  });
}

describe('blind voting — reading the tally', () => {
  it('uses the hidden tally when the database returned one', async () => {
    setup([row({ blindTally: { buy_votes: 7, wait_votes: 3 } })]);

    const request = await fetchRequestById('req-1', 'viewer-1');

    // The viewer has voted, so RLS handed over blind_tallies and the
    // zeroed public columns must not be what the screen renders.
    expect(request?.buy_votes).toBe(7);
    expect(request?.wait_votes).toBe(3);
  });

  it('leaves the zeros alone when the viewer is not entitled to the tally', async () => {
    setup([row({ blindTally: null })]);

    const request = await fetchRequestById('req-1', 'viewer-1');

    expect(request?.buy_votes).toBe(0);
    expect(request?.wait_votes).toBe(0);
  });

  it('accepts the embed as an array, which is how PostgREST may send it', async () => {
    setup([row({ blindTally: [{ buy_votes: 2, wait_votes: 5 }] })]);

    const request = await fetchRequestById('req-1', 'viewer-1');

    expect(request?.buy_votes).toBe(2);
    expect(request?.wait_votes).toBe(5);
  });

  /**
   * A non-blind request keeps its counts on the request row. If a stray
   * tally row ever came back for one, the row must still win - the two
   * are only ever in sync for blind requests.
   */
  it('ignores a tally row on a request that is not blind', async () => {
    setup([
      row({
        blind_voting: false,
        buy_votes: 11,
        wait_votes: 4,
        blindTally: { buy_votes: 0, wait_votes: 0 },
      }),
    ]);

    const request = await fetchRequestById('req-1', 'viewer-1');

    expect(request?.buy_votes).toBe(11);
    expect(request?.wait_votes).toBe(4);
  });

  it('does not leak the embed onto the object the app passes around', async () => {
    setup([row({ blindTally: { buy_votes: 1, wait_votes: 1 } })]);

    const request = await fetchRequestById('req-1', 'viewer-1');

    expect(request).not.toHaveProperty('blindTally');
  });
});

describe('canSeeResults', () => {
  const base = { blindVoting: true, isAuthor: false, hasVoted: false, isClosed: false };

  it('shows an ordinary vote to everyone', () => {
    expect(canSeeResults({ ...base, blindVoting: false })).toBe(true);
  });

  it('hides a blind vote from someone who has not voted', () => {
    expect(canSeeResults(base)).toBe(false);
  });

  it.each([
    ['the author', { isAuthor: true }],
    ['someone who has voted', { hasVoted: true }],
    ['everyone once it closes', { isClosed: true }],
  ])('reveals a blind vote to %s', (_label, patch) => {
    expect(canSeeResults({ ...base, ...patch })).toBe(true);
  });
});
