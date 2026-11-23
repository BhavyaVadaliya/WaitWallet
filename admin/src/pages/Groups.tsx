import { useState } from 'react';
import { useQuery } from '@tanstack/react-query';

import { Badge, Banner, DataTable, PageHead, Pagination, formatDate } from '@/components/ui';
import { PAGE_SIZE } from '@/lib/queries';
import { supabase } from '@/lib/supabase';

type Row = {
  id: string;
  name: string;
  description: string | null;
  is_private: boolean;
  members_count: number;
  created_at: string;
  owner: { username: string } | null;
};

async function loadGroups(page: number, search: string) {
  let query = supabase
    .from('groups')
    .select(
      `id, name, description, is_private, members_count, created_at,
       owner:profiles!groups_owner_id_fkey (username)`,
      { count: 'exact' },
    )
    .order('created_at', { ascending: false })
    .range(page * PAGE_SIZE, page * PAGE_SIZE + PAGE_SIZE - 1);

  const term = search.trim().replace(/[%,]/g, '');
  if (term) query = query.ilike('name', `%${term}%`);

  const { data, error, count } = await query;
  if (error) throw error;
  return { rows: (data ?? []) as unknown as Row[], count: count ?? 0 };
}

export function Groups() {
  const [page, setPage] = useState(0);
  const [search, setSearch] = useState('');

  const groups = useQuery({
    queryKey: ['groups', page, search],
    queryFn: () => loadGroups(page, search),
  });

  return (
    <>
      <PageHead title="Groups" emoji="🔒" subtitle="Private circles and their membership counts" />

      <Banner tone="info" title="Private group content stays private">
        Row Level Security applies to this console too. A private group&rsquo;s requests and member
        list are only readable by its members, even for an admin — that is deliberate, so the
        privacy promise made to users holds. Moderation acts on reported items by id.
      </Banner>

      <div className="toolbar">
        <input
          className="input"
          placeholder="Search group names…"
          value={search}
          onChange={(event) => {
            setPage(0);
            setSearch(event.target.value);
          }}
        />
      </div>

      <DataTable<Row>
        rows={groups.data?.rows}
        isLoading={groups.isLoading}
        error={groups.isError ? groups.error : undefined}
        emptyTitle="No groups found"
        emptyHint="Private groups you are not a member of are not listed."
        keyOf={(row) => row.id}
        columns={[
          {
            header: 'Group',
            render: (row) => (
              <>
                <div className="cell-main">{row.name}</div>
                {row.description ? <div className="cell-sub">{row.description}</div> : null}
              </>
            ),
          },
          {
            header: 'Owner',
            render: (row) => <span className="cell-sub">@{row.owner?.username ?? '—'}</span>,
          },
          { header: 'Members', render: (row) => row.members_count },
          {
            header: 'Privacy',
            render: (row) =>
              row.is_private ? (
                <Badge tone="amber">Private</Badge>
              ) : (
                <Badge tone="blue">Open</Badge>
              ),
          },
          {
            header: 'Created',
            render: (row) => <span className="cell-sub">{formatDate(row.created_at)}</span>,
          },
        ]}
        footer={
          <Pagination
            page={page}
            pageSize={PAGE_SIZE}
            count={groups.data?.count ?? 0}
            onChange={setPage}
          />
        }
      />
    </>
  );
}
