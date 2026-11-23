import { useState } from 'react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';

import { Badge, Banner, DataTable, PageHead, Pagination, formatDate } from '@/components/ui';
import { useAuth } from '@/lib/auth';
import { PAGE_SIZE } from '@/lib/queries';
import { supabase } from '@/lib/supabase';
import type { ReportStatus } from '@shared/types/database';

type Row = {
  id: string;
  target_type: 'request' | 'comment' | 'profile' | 'group';
  target_id: string;
  reason_code: string;
  details: string | null;
  status: string;
  created_at: string;
  reporter: { username: string } | null;
};

type StatusFilter = ReportStatus | 'all';

async function loadReports(page: number, status: StatusFilter) {
  let query = supabase
    .from('reports')
    .select(
      `id, target_type, target_id, reason_code, details, status, created_at,
       reporter:profiles!reports_reporter_id_fkey (username)`,
      { count: 'exact' },
    )
    .order('created_at', { ascending: false })
    .range(page * PAGE_SIZE, page * PAGE_SIZE + PAGE_SIZE - 1);

  if (status !== 'all') query = query.eq('status', status);

  const { data, error, count } = await query;
  if (error) throw error;
  return { rows: (data ?? []) as unknown as Row[], count: count ?? 0 };
}

export function Reports() {
  const { isModerator } = useAuth();
  const queryClient = useQueryClient();

  const [page, setPage] = useState(0);
  const [status, setStatus] = useState<StatusFilter>('pending');

  const reports = useQuery({
    queryKey: ['reports', page, status],
    queryFn: () => loadReports(page, status),
  });

  /**
   * Every outcome goes through moderate_content(), which applies the
   * action, writes a moderation_actions row and closes the report in
   * one transaction. Nothing here updates the reports table directly.
   */
  const resolve = useMutation({
    mutationFn: async ({ row, action }: { row: Row; action: string }) => {
      const { error } = await supabase.rpc('moderate_content', {
        p_target_type: row.target_type,
        p_target_id: row.target_id,
        p_action: action,
        p_report_id: row.id,
      });
      if (error) throw error;
    },
    onSuccess: () => void queryClient.invalidateQueries({ queryKey: ['reports'] }),
    onError: (error) => window.alert(`That did not work: ${(error as Error).message}`),
  });

  if (!isModerator) {
    return (
      <>
        <PageHead title="Reports" emoji="🚩" />
        <Banner tone="warn" title="Moderator access required">
          Your account can sign in, but the database will refuse these queries. Ask a super admin
          for the moderator role.
        </Banner>
      </>
    );
  }

  return (
    <>
      <PageHead
        title="Reports"
        emoji="🚩"
        subtitle="Resolving a report applies the action and records who did it"
      />

      <div className="toolbar">
        <select
          className="select"
          value={status}
          onChange={(event) => {
            setPage(0);
            setStatus(event.target.value as StatusFilter);
          }}
        >
          <option value="pending">Pending</option>
          <option value="reviewing">Reviewing</option>
          <option value="resolved">Resolved</option>
          <option value="dismissed">Dismissed</option>
          <option value="all">All</option>
        </select>
      </div>

      <DataTable<Row>
        rows={reports.data?.rows}
        isLoading={reports.isLoading}
        error={reports.isError ? reports.error : undefined}
        emptyTitle="Nothing in this queue"
        emptyHint="Reports appear here as users submit them."
        keyOf={(row) => row.id}
        columns={[
          {
            header: 'Report',
            render: (row) => (
              <>
                <div className="cell-main">
                  {row.reason_code} on a {row.target_type}
                </div>
                {row.details ? <div className="cell-sub">“{row.details}”</div> : null}
                <div className="cell-mono">{row.target_id}</div>
              </>
            ),
          },
          {
            header: 'Reporter',
            render: (row) => (
              <span className="cell-sub">@{row.reporter?.username ?? 'deleted user'}</span>
            ),
          },
          {
            header: 'Filed',
            render: (row) => <span className="cell-sub">{formatDate(row.created_at)}</span>,
          },
          {
            header: 'Status',
            render: (row) => (
              <Badge
                tone={
                  row.status === 'pending'
                    ? 'amber'
                    : row.status === 'resolved'
                      ? 'green'
                      : 'neutral'
                }
              >
                {row.status}
              </Badge>
            ),
          },
          {
            header: '',
            render: (row) =>
              row.status === 'pending' || row.status === 'reviewing' ? (
                <div className="row-actions">
                  <button
                    className="btn outline sm"
                    disabled={resolve.isPending}
                    onClick={() => resolve.mutate({ row, action: 'dismiss_report' })}
                  >
                    Dismiss
                  </button>
                  <button
                    className="btn danger sm"
                    disabled={resolve.isPending || row.target_type === 'group'}
                    onClick={() => {
                      if (window.confirm(`Hide this ${row.target_type}?`)) {
                        resolve.mutate({ row, action: 'hide' });
                      }
                    }}
                  >
                    Hide content
                  </button>
                </div>
              ) : (
                <span className="cell-sub">closed</span>
              ),
          },
        ]}
        footer={
          <Pagination
            page={page}
            pageSize={PAGE_SIZE}
            count={reports.data?.count ?? 0}
            onChange={setPage}
          />
        }
      />
    </>
  );
}
