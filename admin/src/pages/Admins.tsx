import { useState } from 'react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';

import { Badge, Banner, Card, DataTable, PageHead, formatDate } from '@/components/ui';
import { useAuth } from '@/lib/auth';
import { supabase } from '@/lib/supabase';
import type { AppRole } from '@shared/types/database';

type Row = {
  user_id: string;
  role: AppRole;
  granted_at: string;
  profile: { username: string; display_name: string | null } | null;
};

const ROLE_HELP: Record<AppRole, string> = {
  super_admin: 'Everything, including granting roles and changing app settings.',
  moderator: 'Reports, hiding content, suspending users, categories and game products.',
  analyst: 'Read-only access to dashboards and analytics.',
};

async function loadAdmins() {
  const { data, error } = await supabase
    .from('user_roles')
    .select(
      'user_id, role, granted_at, profile:profiles!user_roles_user_id_fkey (username, display_name)',
    )
    .order('granted_at', { ascending: false });

  if (error) throw error;
  return (data ?? []) as unknown as Row[];
}

export function Admins() {
  const { isSuperAdmin, session } = useAuth();
  const queryClient = useQueryClient();

  const [username, setUsername] = useState('');
  const [role, setRole] = useState<AppRole>('moderator');

  const admins = useQuery({ queryKey: ['admins'], queryFn: loadAdmins, enabled: isSuperAdmin });

  /**
   * Granting goes through grant_role(), which checks the caller is a
   * super_admin inside the database and writes an audit entry. There is
   * no INSERT policy on user_roles, so this is the only route — a user
   * cannot promote themselves even with a valid session.
   */
  const grant = useMutation({
    mutationFn: async () => {
      const { data: profile, error: lookupError } = await supabase
        .from('profiles')
        .select('id, username')
        .eq('username', username.trim())
        .maybeSingle();

      if (lookupError) throw lookupError;
      if (!profile) throw new Error(`No user with the username "${username.trim()}".`);

      const { error } = await supabase.rpc('grant_role', {
        p_user: profile.id,
        p_role: role,
      });
      if (error) throw error;
    },
    onSuccess: () => {
      setUsername('');
      void queryClient.invalidateQueries({ queryKey: ['admins'] });
    },
    onError: (error) => window.alert(`That did not work: ${(error as Error).message}`),
  });

  const revoke = useMutation({
    mutationFn: async (row: Row) => {
      const { error } = await supabase.rpc('revoke_role', {
        p_user: row.user_id,
        p_role: row.role,
      });
      if (error) throw error;
    },
    onSuccess: () => void queryClient.invalidateQueries({ queryKey: ['admins'] }),
    onError: (error) => window.alert(`That did not work: ${(error as Error).message}`),
  });

  if (!isSuperAdmin) {
    return (
      <>
        <PageHead title="Admin users" emoji="🛡️" />
        <Banner tone="warn" title="Super admin access required">
          Only a super admin can view or change role assignments. The database enforces this —
          hiding the page is just a courtesy.
        </Banner>
      </>
    );
  }

  return (
    <>
      <PageHead
        title="Admin users"
        emoji="🛡️"
        subtitle="Who holds staff privileges, and what each role can do"
      />

      <Banner tone="danger" title="Roles are the keys to the building">
        Grant the narrowest role that does the job. Every grant and revoke is written to the audit
        log with your user id. The last remaining super admin cannot be revoked, so you cannot lock
        everyone out.
      </Banner>

      <Card style={{ marginBottom: 18 }}>
        <h3 style={{ marginBottom: 12 }}>Grant a role</h3>
        <div style={{ display: 'flex', gap: 10, flexWrap: 'wrap', alignItems: 'flex-end' }}>
          <div style={{ flex: '1 1 220px' }}>
            <label style={{ fontSize: 13, color: 'var(--text-secondary)' }}>Username</label>
            <input
              className="input"
              value={username}
              placeholder="thriftyowl"
              onChange={(event) => setUsername(event.target.value)}
            />
          </div>
          <div style={{ flex: '0 1 200px' }}>
            <label style={{ fontSize: 13, color: 'var(--text-secondary)' }}>Role</label>
            <select
              className="select"
              value={role}
              onChange={(event) => setRole(event.target.value as AppRole)}
            >
              <option value="moderator">Moderator</option>
              <option value="analyst">Analyst</option>
              <option value="super_admin">Super admin</option>
            </select>
          </div>
          <button
            className="btn"
            disabled={!username.trim() || grant.isPending}
            onClick={() => {
              if (
                window.confirm(
                  `Grant ${role.replace('_', ' ')} to @${username.trim()}?\n\n${ROLE_HELP[role]}`,
                )
              ) {
                grant.mutate();
              }
            }}
          >
            Grant
          </button>
        </div>
        <p style={{ fontSize: 13, color: 'var(--text-secondary)', marginTop: 10, marginBottom: 0 }}>
          {ROLE_HELP[role]}
        </p>
      </Card>

      <DataTable<Row>
        rows={admins.data}
        isLoading={admins.isLoading}
        error={admins.isError ? admins.error : undefined}
        emptyTitle="No roles assigned"
        emptyHint="Grant the first role above."
        keyOf={(row) => `${row.user_id}-${row.role}`}
        columns={[
          {
            header: 'User',
            render: (row) => (
              <>
                <div className="cell-main">
                  {row.profile?.display_name || row.profile?.username || 'Unknown'}
                  {row.user_id === session?.user.id ? ' (you)' : ''}
                </div>
                <div className="cell-sub">@{row.profile?.username ?? '—'}</div>
              </>
            ),
          },
          {
            header: 'Role',
            render: (row) => (
              <Badge
                tone={
                  row.role === 'super_admin' ? 'red' : row.role === 'moderator' ? 'amber' : 'blue'
                }
              >
                {row.role.replace('_', ' ')}
              </Badge>
            ),
          },
          {
            header: 'Granted',
            render: (row) => <span className="cell-sub">{formatDate(row.granted_at)}</span>,
          },
          {
            header: '',
            render: (row) => (
              <button
                className="btn danger sm"
                disabled={revoke.isPending}
                onClick={() => {
                  if (
                    window.confirm(
                      `Revoke ${row.role.replace('_', ' ')} from @${row.profile?.username ?? 'this user'}?`,
                    )
                  ) {
                    revoke.mutate(row);
                  }
                }}
              >
                Revoke
              </button>
            ),
          },
        ]}
      />
    </>
  );
}
