import { useState } from 'react';
import { useQuery } from '@tanstack/react-query';

import { Badge, Banner, DataTable, PageHead, Pagination, formatDate } from '@/components/ui';
import { useAuth } from '@/lib/auth';
import { PAGE_SIZE } from '@/lib/queries';
import { supabase } from '@/lib/supabase';

type Row = {
  id: number;
  action: string;
  entity_type: string | null;
  entity_id: string | null;
  metadata: unknown;
  created_at: string;
  actor: { username: string } | null;
};

async function loadLogs(page: number, search: string) {
  let query = supabase
    .from('audit_logs')
    .select(
      `id, action, entity_type, entity_id, metadata, created_at,
       actor:profiles!audit_logs_actor_id_fkey (username)`,
      { count: 'exact' },
    )
    .order('created_at', { ascending: false })
    .range(page * PAGE_SIZE, page * PAGE_SIZE + PAGE_SIZE - 1);

  const term = search.trim().replace(/[%,]/g, '');
  if (term) query = query.ilike('action', `%${term}%`);

  const { data, error, count } = await query;
  if (error) throw error;
  return { rows: (data ?? []) as unknown as Row[], count: count ?? 0 };
}

export function AuditLogs() {
  const { isModerator } = useAuth();
  const [page, setPage] = useState(0);
  const [search, setSearch] = useState('');

  const logs = useQuery({
    queryKey: ['audit', page, search],
    queryFn: () => loadLogs(page, search),
    enabled: isModerator,
  });

  if (!isModerator) {
    return (
      <>
        <PageHead title="Audit log" emoji="📜" />
        <Banner tone="warn" title="Moderator access required">
          The audit log is readable by staff only.
        </Banner>
      </>
    );
  }

  return (
    <>
      <PageHead title="Audit log" emoji="📜" subtitle="Append-only record of privileged actions" />

      <Banner tone="info" title="This log cannot be edited">
        There is no UPDATE or DELETE policy on audit_logs for any role, including super admins.
        Entries can be read, never rewritten.
      </Banner>

      <div className="toolbar">
        <input
          className="input"
          placeholder="Filter by action, e.g. role.grant"
          value={search}
          onChange={(event) => {
            setPage(0);
            setSearch(event.target.value);
          }}
        />
      </div>

      <DataTable<Row>
        rows={logs.data?.rows}
        isLoading={logs.isLoading}
        error={logs.isError ? logs.error : undefined}
        emptyTitle="Nothing logged yet"
        emptyHint="Role grants, moderation actions and account deletions appear here."
        keyOf={(row) => String(row.id)}
        columns={[
          {
            header: 'Action',
            render: (row) => (
              <Badge tone={row.action.startsWith('role.') ? 'red' : 'amber'}>{row.action}</Badge>
            ),
          },
          {
            header: 'Actor',
            render: (row) => <span className="cell-sub">@{row.actor?.username ?? 'system'}</span>,
          },
          {
            header: 'Target',
            render: (row) => (
              <>
                <div className="cell-sub">{row.entity_type ?? '—'}</div>
                {row.entity_id ? <div className="cell-mono">{row.entity_id}</div> : null}
              </>
            ),
          },
          {
            header: 'Detail',
            render: (row) => (
              <span className="cell-mono">
                {row.metadata ? JSON.stringify(row.metadata).slice(0, 120) : '—'}
              </span>
            ),
          },
          {
            header: 'When',
            render: (row) => <span className="cell-sub">{formatDate(row.created_at)}</span>,
          },
        ]}
        footer={
          <Pagination
            page={page}
            pageSize={PAGE_SIZE}
            count={logs.data?.count ?? 0}
            onChange={setPage}
          />
        }
      />
    </>
  );
}
