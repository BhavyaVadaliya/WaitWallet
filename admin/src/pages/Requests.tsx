import { useState } from 'react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';

import { Badge, DataTable, PageHead, Pagination, formatDate, formatMoney } from '@/components/ui';
import { useAuth } from '@/lib/auth';
import { PAGE_SIZE } from '@/lib/queries';
import { supabase } from '@/lib/supabase';

type Row = {
  id: string;
  title: string;
  price: number;
  currency: string;
  status: string;
  moderation: string;
  visibility: string;
  decision: string | null;
  buy_votes: number;
  wait_votes: number;
  comments_count: number;
  created_at: string;
  author: { username: string; display_name: string | null } | null;
};

async function loadRequests(page: number, search: string, filter: string) {
  let query = supabase
    .from('purchase_requests')
    .select(
      `id, title, price, currency, status, moderation, visibility, decision,
       buy_votes, wait_votes, comments_count, created_at,
       author:profiles!purchase_requests_author_id_fkey (username, display_name)`,
      { count: 'exact' },
    )
    .order('created_at', { ascending: false })
    .range(page * PAGE_SIZE, page * PAGE_SIZE + PAGE_SIZE - 1);

  const term = search.trim().replace(/[%,]/g, '');
  if (term) query = query.ilike('title', `%${term}%`);

  if (filter === 'hidden') query = query.in('moderation', ['hidden', 'removed']);
  if (filter === 'open') query = query.eq('status', 'open');
  if (filter === 'decided') query = query.not('decision', 'is', null);

  const { data, error, count } = await query;
  if (error) throw error;
  return { rows: (data ?? []) as unknown as Row[], count: count ?? 0 };
}

export function Requests() {
  const { isModerator } = useAuth();
  const queryClient = useQueryClient();

  const [page, setPage] = useState(0);
  const [search, setSearch] = useState('');
  const [filter, setFilter] = useState('all');

  const requests = useQuery({
    queryKey: ['requests', page, search, filter],
    queryFn: () => loadRequests(page, search, filter),
  });

  const moderate = useMutation({
    mutationFn: async ({ id, action }: { id: string; action: string }) => {
      const { error } = await supabase.rpc('moderate_content', {
        p_target_type: 'request',
        p_target_id: id,
        p_action: action,
      });
      if (error) throw error;
    },
    onSuccess: () => void queryClient.invalidateQueries({ queryKey: ['requests'] }),
    onError: (error) => window.alert(`That did not work: ${(error as Error).message}`),
  });

  return (
    <>
      <PageHead
        title="Purchase requests"
        emoji="🛍️"
        subtitle="Hiding a request removes it from every feed but keeps it for the author and for review."
      />

      <div className="toolbar">
        <input
          className="input"
          placeholder="Search titles…"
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
          <option value="open">Open for voting</option>
          <option value="decided">Decided</option>
          <option value="hidden">Hidden or removed</option>
        </select>
      </div>

      <DataTable<Row>
        rows={requests.data?.rows}
        isLoading={requests.isLoading}
        error={requests.isError ? requests.error : undefined}
        emptyTitle="No requests match"
        keyOf={(row) => row.id}
        columns={[
          {
            header: 'Request',
            render: (row) => (
              <>
                <div className="cell-main">{row.title}</div>
                <div className="cell-sub">
                  by @{row.author?.username ?? 'unknown'} · {formatDate(row.created_at)}
                </div>
              </>
            ),
          },
          { header: 'Price', render: (row) => formatMoney(row.price, row.currency) },
          {
            header: 'Votes',
            render: (row) => (
              <span className="cell-sub">
                👍 {row.buy_votes} · ⏳ {row.wait_votes} · 💬 {row.comments_count}
              </span>
            ),
          },
          {
            header: 'Visibility',
            render: (row) => (
              <Badge tone={row.visibility === 'public' ? 'blue' : 'neutral'}>
                {row.visibility}
              </Badge>
            ),
          },
          {
            header: 'Status',
            render: (row) => (
              <div style={{ display: 'flex', gap: 6, flexWrap: 'wrap' }}>
                <Badge tone={row.status === 'open' ? 'green' : 'neutral'}>{row.status}</Badge>
                {row.moderation !== 'visible' ? <Badge tone="red">{row.moderation}</Badge> : null}
                {row.decision ? <Badge tone="amber">{row.decision}</Badge> : null}
              </div>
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
                      onClick={() => {
                        if (window.confirm(`Hide "${row.title}" from every feed?`)) {
                          moderate.mutate({ id: row.id, action: 'hide' });
                        }
                      }}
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
            count={requests.data?.count ?? 0}
            onChange={setPage}
          />
        }
      />
    </>
  );
}
