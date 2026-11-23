import { useState } from 'react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';

import { Badge, DataTable, PageHead, Pagination, formatDate } from '@/components/ui';
import { useAuth } from '@/lib/auth';
import { PAGE_SIZE } from '@/lib/queries';
import { supabase } from '@/lib/supabase';

type Row = {
  id: string;
  username: string;
  display_name: string | null;
  country_code: string | null;
  moderation: string;
  is_suspended: boolean;
  requests_count: number;
  votes_count: number;
  followers_count: number;
  created_at: string;
};

async function loadUsers(page: number, search: string, filter: string) {
  let query = supabase
    .from('profiles')
    .select(
      'id, username, display_name, country_code, moderation, is_suspended, requests_count, votes_count, followers_count, created_at',
      { count: 'exact' },
    )
    .order('created_at', { ascending: false })
    .range(page * PAGE_SIZE, page * PAGE_SIZE + PAGE_SIZE - 1);

  const term = search.trim().replace(/[%,]/g, '');
  if (term) query = query.or(`username.ilike.%${term}%,display_name.ilike.%${term}%`);

  if (filter === 'suspended') query = query.eq('is_suspended', true);
  if (filter === 'hidden') query = query.in('moderation', ['hidden', 'removed']);

  const { data, error, count } = await query;
  if (error) throw error;
  return { rows: (data ?? []) as Row[], count: count ?? 0 };
}

export function Users() {
  const { isModerator } = useAuth();
  const queryClient = useQueryClient();

  const [page, setPage] = useState(0);
  const [search, setSearch] = useState('');
  const [filter, setFilter] = useState('all');

  const users = useQuery({
    queryKey: ['users', page, search, filter],
    queryFn: () => loadUsers(page, search, filter),
  });

  /**
   * Suspension goes through moderate_content(), which verifies the
   * caller is staff inside the database and writes an audit entry.
   * Doing it as a direct UPDATE would skip both.
   */
  const moderate = useMutation({
    mutationFn: async ({ id, action }: { id: string; action: string }) => {
      const { error } = await supabase.rpc('moderate_content', {
        p_target_type: 'profile',
        p_target_id: id,
        p_action: action,
      });
      if (error) throw error;
    },
    onSuccess: () => {
      void queryClient.invalidateQueries({ queryKey: ['users'] });
    },
    onError: (error) => window.alert(`That did not work: ${(error as Error).message}`),
  });

  return (
    <>
      <PageHead
        title="Users"
        emoji="👥"
        subtitle="Every profile. Email addresses live in auth.users and are not exposed here."
      />

      <div className="toolbar">
        <input
          className="input"
          placeholder="Search username or display name…"
          value={search}
          onChange={(event) => {
            setPage(0);
            setSearch(event.target.value);
          }}
        />
        <select
          className="select"
          value={filter}
          onChange={(event) => {
            setPage(0);
            setFilter(event.target.value);
          }}
        >
          <option value="all">All users</option>
          <option value="suspended">Suspended</option>
          <option value="hidden">Hidden or removed</option>
        </select>
      </div>

      <DataTable<Row>
        rows={users.data?.rows}
        isLoading={users.isLoading}
        error={users.isError ? users.error : undefined}
        emptyTitle="No users match"
        emptyHint="Try a different search."
        keyOf={(row) => row.id}
        columns={[
          {
            header: 'User',
            render: (row) => (
              <>
                <div className="cell-main">{row.display_name || row.username}</div>
                <div className="cell-sub">@{row.username}</div>
              </>
            ),
          },
          {
            header: 'Activity',
            render: (row) => (
              <span className="cell-sub">
                {row.requests_count} requests · {row.votes_count} votes · {row.followers_count}{' '}
                followers
              </span>
            ),
          },
          { header: 'Country', render: (row) => row.country_code ?? '—' },
          {
            header: 'Status',
            render: (row) => (
              <div style={{ display: 'flex', gap: 6 }}>
                {row.is_suspended ? (
                  <Badge tone="red">Suspended</Badge>
                ) : (
                  <Badge tone="green">Active</Badge>
                )}
                {row.moderation !== 'visible' ? <Badge tone="amber">{row.moderation}</Badge> : null}
              </div>
            ),
          },
          {
            header: 'Joined',
            render: (row) => <span className="cell-sub">{formatDate(row.created_at)}</span>,
          },
          {
            header: '',
            render: (row) =>
              isModerator ? (
                <div className="row-actions">
                  {row.is_suspended ? (
                    <button
                      className="btn secondary sm"
                      disabled={moderate.isPending}
                      onClick={() => moderate.mutate({ id: row.id, action: 'unsuspend' })}
                    >
                      Unsuspend
                    </button>
                  ) : (
                    <button
                      className="btn danger sm"
                      disabled={moderate.isPending}
                      onClick={() => {
                        if (
                          window.confirm(
                            `Suspend @${row.username} for 30 days? They will not be able to post or vote.`,
                          )
                        ) {
                          moderate.mutate({ id: row.id, action: 'suspend' });
                        }
                      }}
                    >
                      Suspend
                    </button>
                  )}
                </div>
              ) : (
                <span className="cell-sub">read only</span>
              ),
          },
        ]}
        footer={
          <Pagination
            page={page}
            pageSize={PAGE_SIZE}
            count={users.data?.count ?? 0}
            onChange={setPage}
          />
        }
      />
    </>
  );
}
