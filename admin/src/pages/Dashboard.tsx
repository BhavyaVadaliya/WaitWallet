import { Link } from 'react-router-dom';
import { useQuery } from '@tanstack/react-query';

import { Badge, Card, ErrorBox, Loading, PageHead, Stat, formatDate } from '@/components/ui';
import { countRows, countSince, daysAgo } from '@/lib/queries';
import { supabase } from '@/lib/supabase';

async function loadOverview() {
  const [users, newUsers, requests, newRequests, votes, comments, groups, openReports] =
    await Promise.all([
      countRows('profiles'),
      countSince('profiles', 'created_at', daysAgo(7)),
      countRows('purchase_requests'),
      countSince('purchase_requests', 'created_at', daysAgo(7)),
      countRows('votes'),
      countRows('comments'),
      countRows('groups'),
      countRows('reports', (query) => query.eq('status', 'pending')),
    ]);

  return { users, newUsers, requests, newRequests, votes, comments, groups, openReports };
}

async function loadRecentRequests() {
  const { data, error } = await supabase
    .from('purchase_requests')
    .select('id, title, price, currency, status, moderation, created_at, buy_votes, wait_votes')
    .order('created_at', { ascending: false })
    .limit(8);

  if (error) throw error;
  return data ?? [];
}

async function loadPendingReports() {
  const { data, error } = await supabase
    .from('reports')
    .select('id, target_type, reason_code, created_at, status')
    .eq('status', 'pending')
    .order('created_at', { ascending: false })
    .limit(6);

  if (error) throw error;
  return data ?? [];
}

export function Dashboard() {
  const overview = useQuery({ queryKey: ['overview'], queryFn: loadOverview });
  const recent = useQuery({ queryKey: ['recent-requests'], queryFn: loadRecentRequests });
  const reports = useQuery({ queryKey: ['pending-reports'], queryFn: loadPendingReports });

  if (overview.isLoading) return <Loading label="Gathering numbers…" />;
  if (overview.isError) return <ErrorBox error={overview.error} />;

  const data = overview.data!;

  return (
    <>
      <PageHead
        title="Dashboard"
        emoji="📊"
        subtitle="Live figures, read straight from the database"
      />

      <div className="grid grid-4" style={{ marginBottom: 20 }}>
        <Stat label="Users" value={data.users} hint={`+${data.newUsers} in the last 7 days`} />
        <Stat
          label="Purchase requests"
          value={data.requests}
          hint={`+${data.newRequests} in the last 7 days`}
        />
        <Stat label="Votes cast" value={data.votes} hint="Across every request" />
        <Stat
          label="Open reports"
          value={data.openReports}
          hint={data.openReports > 0 ? 'Needs a moderator' : 'Nothing waiting'}
        />
      </div>

      <div className="grid grid-4" style={{ marginBottom: 24 }}>
        <Stat label="Comments" value={data.comments} />
        <Stat label="Groups" value={data.groups} />
        <Stat
          label="Votes per request"
          value={data.requests > 0 ? (data.votes / data.requests).toFixed(1) : '0'}
          hint="Average engagement"
        />
        <Stat
          label="Comments per request"
          value={data.requests > 0 ? (data.comments / data.requests).toFixed(1) : '0'}
        />
      </div>

      <div className="grid grid-2">
        <Card>
          <div style={{ display: 'flex', justifyContent: 'space-between', marginBottom: 12 }}>
            <h3>🛍️ Latest requests</h3>
            <Link to="/requests">See all</Link>
          </div>

          {recent.isLoading ? (
            <Loading />
          ) : recent.isError ? (
            <ErrorBox error={recent.error} />
          ) : (
            <div>
              {(recent.data ?? []).map((request) => (
                <div
                  key={request.id}
                  style={{
                    display: 'flex',
                    alignItems: 'center',
                    gap: 10,
                    padding: '9px 0',
                    borderTop: '1px solid var(--border)',
                  }}
                >
                  <div style={{ flex: 1, minWidth: 0 }}>
                    <div
                      className="cell-main"
                      style={{ overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}
                    >
                      {request.title}
                    </div>
                    <div className="cell-sub">{formatDate(request.created_at)}</div>
                  </div>
                  <Badge tone={request.moderation === 'visible' ? 'green' : 'red'}>
                    {request.moderation}
                  </Badge>
                  <span className="cell-sub" style={{ whiteSpace: 'nowrap' }}>
                    👍 {request.buy_votes} · ⏳ {request.wait_votes}
                  </span>
                </div>
              ))}
            </div>
          )}
        </Card>

        <Card>
          <div style={{ display: 'flex', justifyContent: 'space-between', marginBottom: 12 }}>
            <h3>🚩 Reports waiting</h3>
            <Link to="/reports">Moderation queue</Link>
          </div>

          {reports.isLoading ? (
            <Loading />
          ) : reports.isError ? (
            <ErrorBox error={reports.error} />
          ) : (reports.data ?? []).length === 0 ? (
            <div style={{ color: 'var(--text-secondary)', padding: '16px 0' }}>
              ✅ Nothing in the queue.
            </div>
          ) : (
            (reports.data ?? []).map((report) => (
              <div
                key={report.id}
                style={{
                  display: 'flex',
                  alignItems: 'center',
                  gap: 10,
                  padding: '9px 0',
                  borderTop: '1px solid var(--border)',
                }}
              >
                <Badge tone="amber">{report.target_type}</Badge>
                <span style={{ flex: 1 }}>{report.reason_code}</span>
                <span className="cell-sub">{formatDate(report.created_at)}</span>
              </div>
            ))
          )}
        </Card>
      </div>
    </>
  );
}
