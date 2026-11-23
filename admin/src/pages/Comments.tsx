import { useState } from 'react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';

import { Badge, DataTable, PageHead, Pagination, formatDate } from '@/components/ui';
import { useAuth } from '@/lib/auth';
import { PAGE_SIZE } from '@/lib/queries';
import { supabase } from '@/lib/supabase';

type Row = {
  id: string;
  body: string;
  moderation: string;
  likes_count: number;
  created_at: string;
  request_id: string;
  author: { username: string } | null;
};

async function loadComments(page: number, search: string, filter: string) {
  let query = supabase
    .from('comments')
    .select(
      `id, body, moderation, likes_count, created_at, request_id,
       author:profiles!comments_author_id_fkey (username)`,
      { count: 'exact' },
    )
    .order('created_at', { ascending: false })
    .range(page * PAGE_SIZE, page * PAGE_SIZE + PAGE_SIZE - 1);

  const term = search.trim().replace(/[%,]/g, '');
  if (term) query = query.ilike('body', `%${term}%`);
  if (filter === 'hidden') query = query.in('moderation', ['hidden', 'removed']);

  const { data, error, count } = await query;
  if (error) throw error;
  return { rows: (data ?? []) as unknown as Row[], count: count ?? 0 };
}

export function Comments() {
  const { isModerator } = useAuth();
  const queryClient = useQueryClient();

  const [page, setPage] = useState(0);
  const [search, setSearch] = useState('');
  const [filter, setFilter] = useState('all');

  const comments = useQuery({
    queryKey: ['comments', page, search, filter],
    queryFn: () => loadComments(page, search, filter),
  });

  const moderate = useMutation({
    mutationFn: async ({ id, action }: { id: string; action: string }) => {
      const { error } = await supabase.rpc('moderate_content', {
        p_target_type: 'comment',
        p_target_id: id,
        p_action: action,
      });
      if (error) throw error;
    },
    onSuccess: () => void queryClient.invalidateQueries({ queryKey: ['comments'] }),
    onError: (error) => window.alert(`That did not work: ${(error as Error).message}`),
  });

  return (
    <>
      <PageHead title="Comments" emoji="💬" subtitle="Newest first across every request" />

      <div className="toolbar">
        <input
          className="input"
          placeholder="Search comment text…"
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
          <option value="all">All</option>
          <option value="hidden">Hidden or removed</option>
        </select>
      </div>

      <DataTable<Row>
        rows={comments.data?.rows}
        isLoading={comments.isLoading}
        error={comments.isError ? comments.error : undefined}
        emptyTitle="No comments match"
        keyOf={(row) => row.id}
        columns={[
          {
            header: 'Comment',
            render: (row) => (
              <>
                <div className="cell-main" style={{ maxWidth: 520 }}>
                  {row.body.length > 180 ? `${row.body.slice(0, 180)}…` : row.body}
                </div>
                <div className="cell-sub">
                  @{row.author?.username ?? 'unknown'} · {formatDate(row.created_at)}
                </div>
              </>
            ),
          },
          { header: 'Likes', render: (row) => row.likes_count },
          {
            header: 'Status',
            render: (row) =>
              row.moderation === 'visible' ? (
                <Badge tone="green">visible</Badge>
              ) : (
                <Badge tone="red">{row.moderation}</Badge>
              ),
          },
          {
            header: '',
            render: (row) =>
              isModerator ? (
                <div className="row-actions">
                  {row.moderation === 'visible' ? (
                    <button
                      className="btn danger sm"
                      disabled={moderate.isPending}
                      onClick={() => moderate.mutate({ id: row.id, action: 'hide' })}
                    >
                      Hide
                    </button>
                  ) : (
                    <button
                      className="btn secondary sm"
                      disabled={moderate.isPending}
                      onClick={() => moderate.mutate({ id: row.id, action: 'unhide' })}
                    >
                      Restore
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
            count={comments.data?.count ?? 0}
            onChange={setPage}
          />
        }
      />
    </>
  );
}
