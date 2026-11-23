import { useState } from 'react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';

import { Badge, Banner, Card, DataTable, PageHead, Stat, formatDate } from '@/components/ui';
import { useAuth } from '@/lib/auth';
import { countRows } from '@/lib/queries';
import { supabase } from '@/lib/supabase';

type Row = {
  id: string;
  type: string;
  title: string;
  body: string | null;
  read_at: string | null;
  created_at: string;
};

async function loadRecent() {
  const { data, error } = await supabase
    .from('notifications')
    .select('id, type, title, body, read_at, created_at')
    .order('created_at', { ascending: false })
    .limit(25);

  if (error) throw error;
  return (data ?? []) as Row[];
}

async function loadStats() {
  const [total, devices] = await Promise.all([
    countRows('notifications'),
    countRows('user_devices'),
  ]);
  return { total, devices };
}

export function Notifications() {
  const { isSuperAdmin, session } = useAuth();
  const queryClient = useQueryClient();

  const [title, setTitle] = useState('');
  const [body, setBody] = useState('');

  const recent = useQuery({ queryKey: ['notifications-recent'], queryFn: loadRecent });
  const stats = useQuery({ queryKey: ['notifications-stats'], queryFn: loadStats });

  /**
   * A deliberate limitation.
   *
   * public.notifications has no INSERT policy: rows are written only by
   * the database triggers that react to real events. That is what stops
   * a compromised client spamming other people's inboxes, and it also
   * means this console cannot broadcast to everyone from the browser.
   *
   * Sending a real announcement needs a server-side job (an Edge
   * Function with the service-role key, or a SQL script). What this
   * form does is send one notification to YOURSELF, which is enough to
   * check wording and deep links before writing that job.
   */
  const sendTest = useMutation({
    mutationFn: async () => {
      if (!session?.user.id) throw new Error('Not signed in.');

      const { error } = await supabase.rpc('send_test_notification', {
        p_title: title.trim(),
        p_body: body.trim() || null,
      });

      if (error) throw error;
    },
    onSuccess: () => {
      setTitle('');
      setBody('');
      void queryClient.invalidateQueries({ queryKey: ['notifications-recent'] });
    },
    onError: (error) =>
      window.alert(
        `Could not send: ${(error as Error).message}\n\n` +
          'send_test_notification() writes only to your own inbox. Broadcasts belong in a ' +
          'server-side job — see docs/ADMIN.md.',
      ),
  });

  return (
    <>
      <PageHead
        title="Notifications"
        emoji="🔔"
        subtitle="What the app has delivered, and what you can reach"
      />

      <div className="grid grid-4" style={{ marginBottom: 20 }}>
        <Stat
          label="Notifications created"
          value={stats.data?.total ?? '—'}
          hint="Written by database triggers"
        />
        <Stat
          label="Registered devices"
          value={stats.data?.devices ?? '—'}
          hint="Push tokens stored, optional feature"
        />
      </div>

      <Banner tone="warn" title="Broadcasts are not sent from the browser">
        Notifications are written by database triggers in response to real events, and the table has
        no INSERT policy for clients. That is what stops anyone spamming inboxes. A genuine
        announcement needs a server-side job with the service-role key — never ship that key to this
        dashboard.
      </Banner>

      {isSuperAdmin ? (
        <Card style={{ marginBottom: 18 }}>
          <h3 style={{ marginBottom: 4 }}>Send yourself a test</h3>
          <p style={{ color: 'var(--text-secondary)', fontSize: 13, marginTop: 0 }}>
            Checks wording and delivery against your own account only.
          </p>
          <div style={{ display: 'grid', gap: 10 }}>
            <input
              className="input"
              placeholder="Title"
              value={title}
              onChange={(event) => setTitle(event.target.value)}
            />
            <input
              className="input"
              placeholder="Body (optional)"
              value={body}
              onChange={(event) => setBody(event.target.value)}
            />
            <div>
              <button
                className="btn"
                disabled={!title.trim() || sendTest.isPending}
                onClick={() => sendTest.mutate()}
              >
                Send to myself
              </button>
            </div>
          </div>
        </Card>
      ) : null}

      <DataTable<Row>
        rows={recent.data}
        isLoading={recent.isLoading}
        error={recent.isError ? recent.error : undefined}
        emptyTitle="No notifications visible"
        emptyHint="You only see your own inbox here — RLS applies to admins too."
        keyOf={(row) => row.id}
        columns={[
          {
            header: 'Notification',
            render: (row) => (
              <>
                <div className="cell-main">{row.title}</div>
                {row.body ? <div className="cell-sub">{row.body}</div> : null}
              </>
            ),
          },
          { header: 'Type', render: (row) => <Badge>{row.type}</Badge> },
          {
            header: 'Read',
            render: (row) =>
              row.read_at ? <Badge tone="green">read</Badge> : <Badge tone="amber">unread</Badge>,
          },
          {
            header: 'When',
            render: (row) => <span className="cell-sub">{formatDate(row.created_at)}</span>,
          },
        ]}
      />
    </>
  );
}
