import { useState } from 'react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';

import { Badge, Banner, Card, DataTable, PageHead } from '@/components/ui';
import { useAuth } from '@/lib/auth';
import { supabase } from '@/lib/supabase';

type Row = {
  id: string;
  slug: string;
  name: string;
  emoji: string;
  color: string | null;
  sort_order: number;
  is_active: boolean;
};

async function loadCategories() {
  const { data, error } = await supabase
    .from('categories')
    .select('id, slug, name, emoji, color, sort_order, is_active')
    .order('sort_order', { ascending: true });

  if (error) throw error;
  return (data ?? []) as Row[];
}

export function Categories() {
  const { isModerator } = useAuth();
  const queryClient = useQueryClient();

  const [name, setName] = useState('');
  const [slug, setSlug] = useState('');
  const [emoji, setEmoji] = useState('🛍️');

  const categories = useQuery({ queryKey: ['categories'], queryFn: loadCategories });

  const create = useMutation({
    mutationFn: async () => {
      const { error } = await supabase.from('categories').insert({
        name: name.trim(),
        slug: slug.trim().toLowerCase(),
        emoji: emoji.trim() || '🛍️',
        sort_order: (categories.data?.length ?? 0) * 10 + 10,
      });
      if (error) throw error;
    },
    onSuccess: () => {
      setName('');
      setSlug('');
      setEmoji('🛍️');
      void queryClient.invalidateQueries({ queryKey: ['categories'] });
    },
    onError: (error) => window.alert(`That did not work: ${(error as Error).message}`),
  });

  const toggle = useMutation({
    mutationFn: async (row: Row) => {
      const { error } = await supabase
        .from('categories')
        .update({ is_active: !row.is_active })
        .eq('id', row.id);
      if (error) throw error;
    },
    onSuccess: () => void queryClient.invalidateQueries({ queryKey: ['categories'] }),
    onError: (error) => window.alert(`That did not work: ${(error as Error).message}`),
  });

  return (
    <>
      <PageHead
        title="Categories"
        emoji="🗂️"
        subtitle="The taxonomy users pick from when posting"
      />

      <Banner tone="warn" title="Deactivate rather than delete">
        Turning a category off hides it from the picker and keeps existing requests intact. Deleting
        one would orphan every request that used it.
      </Banner>

      {isModerator ? (
        <Card style={{ marginBottom: 18 }}>
          <h3 style={{ marginBottom: 12 }}>Add a category</h3>
          <div style={{ display: 'flex', gap: 10, flexWrap: 'wrap', alignItems: 'flex-end' }}>
            <div style={{ flex: '1 1 180px' }}>
              <label style={{ fontSize: 13, color: 'var(--text-secondary)' }}>Name</label>
              <input
                className="input"
                value={name}
                placeholder="Outdoor gear"
                onChange={(event) => {
                  setName(event.target.value);
                  setSlug(
                    event.target.value
                      .toLowerCase()
                      .replace(/[^a-z0-9]+/g, '-')
                      .replace(/^-|-$/g, ''),
                  );
                }}
              />
            </div>
            <div style={{ flex: '1 1 160px' }}>
              <label style={{ fontSize: 13, color: 'var(--text-secondary)' }}>Slug</label>
              <input
                className="input"
                value={slug}
                placeholder="outdoor-gear"
                onChange={(event) => setSlug(event.target.value)}
              />
            </div>
            <div style={{ width: 90 }}>
              <label style={{ fontSize: 13, color: 'var(--text-secondary)' }}>Emoji</label>
              <input
                className="input"
                value={emoji}
                maxLength={4}
                onChange={(event) => setEmoji(event.target.value)}
              />
            </div>
            <button
              className="btn"
              disabled={!name.trim() || !slug.trim() || create.isPending}
              onClick={() => create.mutate()}
            >
              Add
            </button>
          </div>
        </Card>
      ) : null}

      <DataTable<Row>
        rows={categories.data}
        isLoading={categories.isLoading}
        error={categories.isError ? categories.error : undefined}
        emptyTitle="No categories yet"
        emptyHint="Add one above, or run supabase/seed.sql."
        keyOf={(row) => row.id}
        columns={[
          {
            header: 'Category',
            render: (row) => (
              <>
                <div className="cell-main">
                  {row.emoji} {row.name}
                </div>
                <div className="cell-mono">{row.slug}</div>
              </>
            ),
          },
          { header: 'Order', render: (row) => row.sort_order },
          {
            header: 'Status',
            render: (row) =>
              row.is_active ? <Badge tone="green">Active</Badge> : <Badge>Hidden</Badge>,
          },
          {
            header: '',
            render: (row) =>
              isModerator ? (
                <button
                  className="btn outline sm"
                  disabled={toggle.isPending}
                  onClick={() => toggle.mutate(row)}
                >
                  {row.is_active ? 'Deactivate' : 'Activate'}
                </button>
              ) : (
                <span className="cell-sub">read only</span>
              ),
          },
        ]}
      />
    </>
  );
}
