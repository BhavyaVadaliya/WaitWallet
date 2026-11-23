import { createMockSupabase, type MockSupabase } from '@/test-utils/mock-supabase';

let mock: MockSupabase;

jest.mock('@/lib/supabase', () => ({
  getSupabase: () => mock.client,
  storageUrl: (bucket: string, path: string | null) =>
    path ? `https://test/${bucket}/${path}` : null,
}));

import { deleteComment } from '../comments';
import { changeMemberRole, declineInvitation, deleteGroup, revokeInvitation } from '../groups';

/**
 * PostgREST reports a row-level-security refusal on UPDATE and DELETE
 * as a *successful* request that matched no rows. There is no error
 * object. A service written the obvious way —
 *
 *   const { error } = await supabase.from('x').delete().eq('id', id);
 *   if (error) throw error;
 *
 * — therefore reports success when the policy refused, and the
 * interface confirms something that never happened.
 *
 * These tests exist because that is an easy mistake to make again: the
 * happy path works perfectly without the check, so nothing catches it
 * until a user deletes someone else's comment and is told it worked.
 */
function withRows(table: string, rows: unknown[]) {
  mock = createMockSupabase({
    tableResults: { [table]: { data: rows, error: null } },
    defaultResult: { data: rows, error: null },
  });
}

describe('a refusal that returns no rows is treated as a refusal', () => {
  const cases: [string, () => Promise<unknown>, string, RegExp][] = [
    ['deleteComment', () => deleteComment('c-1'), 'comments', /not yours/i],
    ['deleteGroup', () => deleteGroup('g-1'), 'groups', /only its owner/i],
    ['revokeInvitation', () => revokeInvitation('i-1'), 'group_invitations', /may not manage/i],
    ['declineInvitation', () => declineInvitation('i-1'), 'group_invitations', /expired/i],
    [
      'changeMemberRole',
      () => changeMemberRole('g-1', 'u-1', 'admin'),
      'group_members',
      /may not manage/i,
    ],
  ];

  it.each(cases)('%s throws when the policy matched nothing', async (_name, call, table) => {
    withRows(table, []);
    await expect(call()).rejects.toThrow();
  });

  it.each(cases)('%s says something a person can act on', async (_name, call, table, message) => {
    withRows(table, []);
    await expect(call()).rejects.toThrow(message);
  });

  it.each(cases)('%s resolves when a row really was affected', async (_name, call, table) => {
    withRows(table, [{ id: 'x', user_id: 'u-1' }]);
    await expect(call()).resolves.toBeUndefined();
  });

  it.each(cases)('%s asks for the affected rows back', async (_name, call, table) => {
    withRows(table, [{ id: 'x', user_id: 'u-1' }]);
    await call();

    // Without a select() the "no rows" case is invisible, so this is
    // the part of the pattern that actually does the work.
    expect(mock.callsTo('select').length).toBeGreaterThan(0);
  });
});
