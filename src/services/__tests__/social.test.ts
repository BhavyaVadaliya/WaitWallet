import { createMockSupabase, type MockSupabase } from '@/test-utils/mock-supabase';

let mock: MockSupabase;

jest.mock('@/lib/supabase', () => ({
  getSupabase: () => mock.client,
  storageUrl: (bucket: string, path: string | null) =>
    path ? `https://test/${bucket}/${path}` : null,
}));

import { blockUser, deleteOwnAccount, reportContent, toggleFollow, toggleSaved } from '../social';
import { addComment, toggleCommentLike } from '../comments';

describe('toggleFollow', () => {
  it('inserts when not currently following', async () => {
    mock = createMockSupabase({ tableResults: { follows: { data: null, error: null } } });

    const result = await toggleFollow('me', 'them', false);

    expect(result).toBe(true);
    expect(mock.callsTo('insert')[0]!.args[0]).toEqual({
      follower_id: 'me',
      followee_id: 'them',
    });
  });

  it('deletes when already following', async () => {
    mock = createMockSupabase({ tableResults: { follows: { data: null, error: null } } });

    const result = await toggleFollow('me', 'them', true);

    expect(result).toBe(false);
    expect(mock.callsTo('delete')).toHaveLength(1);
  });

  /**
   * A double tap races two inserts. The composite primary key rejects
   * the second with 23505, which is the correct outcome, not an error
   * worth showing the user.
   */
  it('treats a duplicate insert as success', async () => {
    mock = createMockSupabase({
      tableResults: { follows: { data: null, error: { code: '23505', message: 'duplicate' } } },
    });

    await expect(toggleFollow('me', 'them', false)).resolves.toBe(true);
  });

  it('still throws on a permission error', async () => {
    mock = createMockSupabase({
      tableResults: { follows: { data: null, error: { code: '42501', message: 'denied' } } },
    });

    await expect(toggleFollow('me', 'them', false)).rejects.toMatchObject({ code: '42501' });
  });
});

describe('toggleSaved', () => {
  it('inserts a wishlist row for the current user only', async () => {
    mock = createMockSupabase({ tableResults: { saved_requests: { data: null, error: null } } });

    await toggleSaved('me', 'req-1', false);

    expect(mock.callsTo('insert')[0]!.args[0]).toEqual({
      user_id: 'me',
      request_id: 'req-1',
    });
  });

  it('removes the row when already saved', async () => {
    mock = createMockSupabase({ tableResults: { saved_requests: { data: null, error: null } } });

    const result = await toggleSaved('me', 'req-1', true);

    expect(result).toBe(false);
    expect(mock.callsTo('delete')).toHaveLength(1);
  });
});

describe('toggleCommentLike', () => {
  it('is idempotent against a duplicate like', async () => {
    mock = createMockSupabase({
      tableResults: {
        comment_likes: { data: null, error: { code: '23505', message: 'duplicate' } },
      },
    });

    await expect(toggleCommentLike('c-1', 'me', false)).resolves.toBe(true);
  });

  it('deletes the like when it already exists', async () => {
    mock = createMockSupabase({ tableResults: { comment_likes: { data: null, error: null } } });

    await expect(toggleCommentLike('c-1', 'me', true)).resolves.toBe(false);
    expect(mock.callsTo('delete')).toHaveLength(1);
  });
});

describe('addComment', () => {
  it('trims the body and records the author and parent', async () => {
    mock = createMockSupabase({
      tableResults: { comments: { data: { id: 'c-1', body: 'Nice' }, error: null } },
    });

    await addComment('req-1', 'me', '  Nice find  ', 'parent-1');

    expect(mock.callsTo('insert')[0]!.args[0]).toEqual({
      request_id: 'req-1',
      author_id: 'me',
      body: 'Nice find',
      parent_id: 'parent-1',
    });
  });

  it('passes a null parent for a top-level comment', async () => {
    mock = createMockSupabase({
      tableResults: { comments: { data: { id: 'c-1' }, error: null } },
    });

    await addComment('req-1', 'me', 'Top level');

    const payload = mock.callsTo('insert')[0]!.args[0] as Record<string, unknown>;
    expect(payload.parent_id).toBeNull();
  });
});

describe('blockUser', () => {
  it('records the block for the blocker', async () => {
    mock = createMockSupabase({ tableResults: { blocks: { data: null, error: null } } });

    await blockUser('me', 'them', 'Spam');

    expect(mock.callsTo('insert')[0]!.args[0]).toEqual({
      blocker_id: 'me',
      blocked_id: 'them',
      reason: 'Spam',
    });
  });
});

describe('reportContent', () => {
  it('submits a report attributed to the reporter', async () => {
    mock = createMockSupabase({ tableResults: { reports: { data: null, error: null } } });

    await reportContent({
      reporterId: 'me',
      targetType: 'request',
      targetId: 'req-1',
      reasonCode: 'spam',
      details: '  looks like an advert  ',
    });

    expect(mock.callsTo('insert')[0]!.args[0]).toEqual({
      reporter_id: 'me',
      target_type: 'request',
      target_id: 'req-1',
      reason_code: 'spam',
      details: 'looks like an advert',
    });
  });

  it('does not surface a duplicate report as an error', async () => {
    mock = createMockSupabase({
      tableResults: { reports: { data: null, error: { code: '23505', message: 'duplicate' } } },
    });

    await expect(
      reportContent({
        reporterId: 'me',
        targetType: 'request',
        targetId: 'req-1',
        reasonCode: 'spam',
      }),
    ).resolves.toBeUndefined();
  });
});

describe('deleteOwnAccount', () => {
  it('goes through the delete_account RPC', async () => {
    mock = createMockSupabase({ rpcResults: { delete_account: { data: null, error: null } } });

    await deleteOwnAccount();

    expect(mock.rpcCalls[0]!.name).toBe('delete_account');
    // No arguments at all: the function derives the account from
    // auth.uid(), so one user can never delete another's.
    expect(mock.rpcCalls[0]!.args).toBeUndefined();
  });

  it('throws when the server refuses', async () => {
    mock = createMockSupabase({
      rpcResults: {
        delete_account: {
          data: null,
          error: { code: '42501', message: 'authentication required' },
        },
      },
    });

    await expect(deleteOwnAccount()).rejects.toMatchObject({ code: '42501' });
  });
});
