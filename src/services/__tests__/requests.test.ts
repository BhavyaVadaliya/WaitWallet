import { createMockSupabase, type MockSupabase } from '@/test-utils/mock-supabase';

let mock: MockSupabase;

jest.mock('@/lib/supabase', () => ({
  getSupabase: () => mock.client,
  storageUrl: (bucket: string, path: string | null) =>
    path ? `https://test/${bucket}/${path}` : null,
  createSignedStorageUrl: (bucket: string, path: string | null) =>
    Promise.resolve(path ? `https://test/${bucket}/${path}?signed=1` : null),
}));

import { createRequest, deleteRequest, recordDecision, updateRequest } from '../requests';

const insertedRow = {
  id: 'req-new',
  author_id: 'user-1',
  title: 'Headphones',
  price: 279.99,
  currency: 'USD',
  closes_at: '2026-01-04T00:00:00Z',
};

const baseInput = {
  title: '  Headphones  ',
  description: null,
  price: 279.99,
  currency: 'USD',
  budget: null,
  categoryId: null,
  reason: '  My old pair broke.  ',
  currentAlternative: null,
  urgency: 'medium' as const,
  visibility: 'public' as const,
  groupId: null,
  blindVoting: false,
  votingHours: 72,
  imageUris: [],
};

describe('createRequest', () => {
  beforeEach(() => {
    mock = createMockSupabase({
      tableResults: {
        purchase_requests: { data: insertedRow, error: null },
        purchase_images: { data: null, error: null },
      },
    });
  });

  it('inserts a real row rather than faking success', async () => {
    const { request, failedImages } = await createRequest(baseInput, 'user-1');

    expect(mock.tables).toContain('purchase_requests');
    expect(request.id).toBe('req-new');
    expect(failedImages).toBe(0);

    const insert = mock.callsTo('insert')[0];
    expect(insert).toBeDefined();
  });

  it('trims the title and reason before inserting', async () => {
    await createRequest(baseInput, 'user-1');

    const payload = mock.callsTo('insert')[0]!.args[0] as Record<string, unknown>;
    expect(payload.title).toBe('Headphones');
    expect(payload.reason).toBe('My old pair broke.');
  });

  it('stamps the author from the argument, never from the caller payload', async () => {
    await createRequest(baseInput, 'user-1');

    const payload = mock.callsTo('insert')[0]!.args[0] as Record<string, unknown>;
    expect(payload.author_id).toBe('user-1');
  });

  it('computes closes_at from the voting window', async () => {
    const before = Date.now();
    await createRequest({ ...baseInput, votingHours: 24 }, 'user-1');

    const payload = mock.callsTo('insert')[0]!.args[0] as Record<string, string>;
    const closesAt = new Date(payload.closes_at!).getTime();

    expect(closesAt).toBeGreaterThan(before);
    // 24 hours, within a generous tolerance for test execution time.
    expect(closesAt - before).toBeGreaterThan(23.9 * 3600_000);
    expect(closesAt - before).toBeLessThan(24.1 * 3600_000);
  });

  /**
   * Mirrors the purchase_requests_group_consistency CHECK constraint:
   * group_id is only ever written for a group-visible request.
   */
  it('drops group_id when visibility is not group', async () => {
    await createRequest({ ...baseInput, visibility: 'public', groupId: 'group-1' }, 'user-1');

    const payload = mock.callsTo('insert')[0]!.args[0] as Record<string, unknown>;
    expect(payload.group_id).toBeNull();
  });

  it('keeps group_id for a group-visible request', async () => {
    await createRequest({ ...baseInput, visibility: 'group', groupId: 'group-1' }, 'user-1');

    const payload = mock.callsTo('insert')[0]!.args[0] as Record<string, unknown>;
    expect(payload.group_id).toBe('group-1');
  });

  it('converts an empty description to null rather than an empty string', async () => {
    await createRequest({ ...baseInput, description: '   ' }, 'user-1');

    const payload = mock.callsTo('insert')[0]!.args[0] as Record<string, unknown>;
    expect(payload.description).toBeNull();
  });

  it('propagates an insert failure instead of swallowing it', async () => {
    mock = createMockSupabase({
      tableResults: {
        purchase_requests: { data: null, error: { code: '42501', message: 'denied' } },
      },
    });

    await expect(createRequest(baseInput, 'user-1')).rejects.toMatchObject({ code: '42501' });
  });
});

describe('updateRequest', () => {
  beforeEach(() => {
    mock = createMockSupabase({
      tableResults: { purchase_requests: { data: insertedRow, error: null } },
    });
  });

  it('only sends the fields that were supplied', async () => {
    await updateRequest('req-1', { title: 'New title' });

    const payload = mock.callsTo('update')[0]!.args[0] as Record<string, unknown>;
    expect(Object.keys(payload)).toEqual(['title']);
    expect(payload.title).toBe('New title');
  });

  it('never sends vote tallies, which are server-owned', async () => {
    await updateRequest('req-1', { title: 'x', price: 5 });

    const payload = mock.callsTo('update')[0]!.args[0] as Record<string, unknown>;
    expect(payload).not.toHaveProperty('buy_votes');
    expect(payload).not.toHaveProperty('wait_votes');
    expect(payload).not.toHaveProperty('moderation');
  });
});

describe('recordDecision', () => {
  it('goes through the record_decision RPC so only the author can set it', async () => {
    mock = createMockSupabase({
      rpcResults: {
        record_decision: { data: { ...insertedRow, decision: 'not_purchased' }, error: null },
      },
    });

    await recordDecision('req-1', 'not_purchased', 'Decided to repair instead.');

    expect(mock.rpcCalls[0]!.name).toBe('record_decision');
    expect(mock.rpcCalls[0]!.args).toEqual({
      p_request_id: 'req-1',
      p_decision: 'not_purchased',
      p_note: 'Decided to repair instead.',
    });
  });
});

describe('deleteRequest', () => {
  it('issues a delete filtered to the id', async () => {
    mock = createMockSupabase({
      tableResults: {
        purchase_requests: { data: [{ id: 'req-1' }], error: null },
        purchase_images: { data: [], error: null },
      },
    });

    await deleteRequest('req-1');

    expect(mock.callsTo('delete')).toHaveLength(1);
    expect(
      mock.callsTo('eq').some((call) => call.args[0] === 'id' && call.args[1] === 'req-1'),
    ).toBe(true);
  });

  it('throws when the database refuses', async () => {
    mock = createMockSupabase({
      tableResults: {
        purchase_requests: { data: null, error: { code: '42501', message: 'denied' } },
        purchase_images: { data: [], error: null },
      },
    });

    await expect(deleteRequest('req-1')).rejects.toMatchObject({ code: '42501' });
  });

  /**
   * RLS refuses a delete by matching no rows rather than by raising, so
   * a bare `if (error) throw` reports success when someone tries to
   * delete a request that is not theirs. The empty result IS the
   * refusal.
   */
  it('treats a delete that matched no rows as a refusal', async () => {
    mock = createMockSupabase({
      tableResults: {
        purchase_requests: { data: [], error: null },
        purchase_images: { data: [], error: null },
      },
    });

    await expect(deleteRequest('req-1')).rejects.toThrow(/not yours/i);
  });

  /**
   * A Postgres cascade clears the purchase_images rows but cannot reach
   * into Storage, so the service has to sweep the bucket itself or the
   * uploaded bytes stay there for good.
   */
  it('removes the stored images after the row is gone', async () => {
    mock = createMockSupabase({
      tableResults: {
        purchase_requests: { data: [{ id: 'req-1' }], error: null },
        purchase_images: {
          data: [{ storage_path: 'user-1/req-1/0.jpg' }, { storage_path: 'user-1/req-1/1.jpg' }],
          error: null,
        },
      },
    });

    await deleteRequest('req-1');

    const removals = mock.callsTo('storage.remove');
    expect(removals).toHaveLength(1);
    expect(removals[0]!.args[0]).toEqual(['user-1/req-1/0.jpg', 'user-1/req-1/1.jpg']);

    // The paths must be read BEFORE the delete; afterwards the rows are
    // gone and there is nothing left to tell us what to sweep.
    expect(mock.tables.indexOf('purchase_images')).toBeLessThan(
      mock.tables.indexOf('purchase_requests'),
    );
  });

  it('still deletes the request when the bucket sweep fails', async () => {
    mock = createMockSupabase({
      tableResults: {
        purchase_requests: { data: [{ id: 'req-1' }], error: null },
        purchase_images: { data: [{ storage_path: 'user-1/req-1/0.jpg' }], error: null },
      },
    });
    mock.client.storage.from = () =>
      ({
        remove: () => Promise.resolve({ data: null, error: { message: 'bucket unreachable' } }),
      }) as never;

    // The row is already gone, so a failed sweep leaves orphaned bytes,
    // not a broken record. Reporting failure here would be misleading.
    await expect(deleteRequest('req-1')).resolves.toBeUndefined();
  });
});
