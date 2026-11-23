import { useState } from 'react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';

import { Badge, Banner, DataTable, PageHead } from '@/components/ui';
import { useAuth } from '@/lib/auth';
import { supabase } from '@/lib/supabase';

type Row = {
  key: string;
  value: unknown;
  description: string | null;
  is_public: boolean;
  updated_at: string;
};

async function loadSettings() {
  const { data, error } = await supabase
    .from('app_settings')
    .select('key, value, description, is_public, updated_at')
    .order('key', { ascending: true });

  if (error) throw error;
  return (data ?? []) as Row[];
}

export function Settings() {
  const { isSuperAdmin } = useAuth();
  const queryClient = useQueryClient();
  const [editing, setEditing] = useState<Record<string, string>>({});

  const settings = useQuery({ queryKey: ['app-settings'], queryFn: loadSettings });

  const save = useMutation({
    mutationFn: async ({ key, raw }: { key: string; raw: string }) => {
      // Stored as jsonb, so the input must be valid JSON. Rejecting it
      // here gives a clearer message than a Postgres parse error.
      let parsed: unknown;
      try {
        parsed = JSON.parse(raw);
      } catch {
        throw new Error('That is not valid JSON. Strings need quotes, e.g. "hello".');
      }

      const { error } = await supabase
        .from('app_settings')
        .update({ value: parsed as never })
        .eq('key', key);

      if (error) throw error;
    },
    onSuccess: (_result, variables) => {
      setEditing((current) => {
        const next = { ...current };
        delete next[variables.key];
        return next;
      });
      void queryClient.invalidateQueries({ queryKey: ['app-settings'] });
    },
    onError: (error) => window.alert(`That did not work: ${(error as Error).message}`),
  });

  if (!isSuperAdmin) {
    return (
      <>
        <PageHead title="App settings" emoji="⚙️" />
        <Banner tone="warn" title="Super admin access required">
          App settings change behaviour for every user, so only a super admin can edit them.
        </Banner>
      </>
    );
  }

  return (
    <>
      <PageHead
        title="App settings"
        emoji="⚙️"
        subtitle="Remote configuration read by the mobile app"
      />

      <Banner tone="warn" title="Public settings ship to every client">
        Anything marked public is readable by anyone with the app installed. Never put a secret here
        — it is remote configuration, not a vault.
      </Banner>

      <DataTable<Row>
        rows={settings.data}
        isLoading={settings.isLoading}
        error={settings.isError ? settings.error : undefined}
        emptyTitle="No settings defined"
        emptyHint="Run supabase/seed.sql to create the defaults."
        keyOf={(row) => row.key}
        columns={[
          {
            header: 'Key',
            render: (row) => (
              <>
                <div className="cell-main">{row.key}</div>
                {row.description ? <div className="cell-sub">{row.description}</div> : null}
              </>
            ),
          },
          {
            header: 'Value',
            width: '320px',
            render: (row) => (
              <input
                className="input"
                value={editing[row.key] ?? JSON.stringify(row.value)}
                onChange={(event) =>
                  setEditing((current) => ({ ...current, [row.key]: event.target.value }))
                }
              />
            ),
          },
          {
            header: 'Scope',
            render: (row) =>
              row.is_public ? <Badge tone="blue">Public</Badge> : <Badge>Staff only</Badge>,
          },
          {
            header: '',
            render: (row) => {
              const dirty =
                editing[row.key] !== undefined && editing[row.key] !== JSON.stringify(row.value);

              return (
                <button
                  className="btn sm"
                  disabled={!dirty || save.isPending}
                  onClick={() => save.mutate({ key: row.key, raw: editing[row.key]! })}
                >
                  Save
                </button>
              );
            },
          },
        ]}
      />
    </>
  );
}
