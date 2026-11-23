import { useState } from 'react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';

import { Badge, Banner, Card, DataTable, PageHead, formatMoney } from '@/components/ui';
import { useAuth } from '@/lib/auth';
import { supabase } from '@/lib/supabase';

type Row = {
  id: string;
  title: string;
  actual_price: number;
  currency: string;
  hint: string | null;
  difficulty: number;
  is_active: boolean;
  image_url: string | null;
  source_note: string | null;
};

async function loadGames() {
  const { data, error } = await supabase
    .from('price_games')
    .select(
      'id, title, actual_price, currency, hint, difficulty, is_active, image_url, source_note',
    )
    .order('created_at', { ascending: false });

  if (error) throw error;
  return (data ?? []) as Row[];
}

export function Games() {
  const { isModerator } = useAuth();
  const queryClient = useQueryClient();

  const [title, setTitle] = useState('');
  const [price, setPrice] = useState('');
  const [hint, setHint] = useState('');
  const [imageUrl, setImageUrl] = useState('');

  const games = useQuery({ queryKey: ['price-games'], queryFn: loadGames });

  const create = useMutation({
    mutationFn: async () => {
      const parsed = Number(price.replace(',', '.'));
      if (!Number.isFinite(parsed) || parsed <= 0) throw new Error('Enter a price above zero.');

      const { error } = await supabase.from('price_games').insert({
        title: title.trim(),
        actual_price: parsed,
        currency: 'USD',
        hint: hint.trim() || null,
        image_url: imageUrl.trim() || null,
        source_note: 'Editorial reference value for gameplay only - not a live market price.',
      });
      if (error) throw error;
    },
    onSuccess: () => {
      setTitle('');
      setPrice('');
      setHint('');
      setImageUrl('');
      void queryClient.invalidateQueries({ queryKey: ['price-games'] });
    },
    onError: (error) => window.alert(`That did not work: ${(error as Error).message}`),
  });

  const toggle = useMutation({
    mutationFn: async (row: Row) => {
      const { error } = await supabase
        .from('price_games')
        .update({ is_active: !row.is_active })
        .eq('id', row.id);
      if (error) throw error;
    },
    onSuccess: () => void queryClient.invalidateQueries({ queryKey: ['price-games'] }),
  });

  return (
    <>
      <PageHead
        title="Game products"
        emoji="🎯"
        subtitle="The answer key for the price-guessing game"
      />

      <Banner tone="warn" title="These prices are editorial, not live">
        Scores are computed server-side from the value you enter here. It is a reference figure
        chosen to make the game playable — never present it to users as a current market price, and
        do not scrape it from a retailer.
      </Banner>

      {isModerator ? (
        <Card style={{ marginBottom: 18 }}>
          <h3 style={{ marginBottom: 12 }}>Add a product</h3>
          <div
            style={{
              display: 'grid',
              gap: 10,
              gridTemplateColumns: 'repeat(auto-fit, minmax(180px, 1fr))',
            }}
          >
            <div>
              <label style={{ fontSize: 13, color: 'var(--text-secondary)' }}>Title</label>
              <input
                className="input"
                value={title}
                placeholder="Mid-range wireless headphones"
                onChange={(event) => setTitle(event.target.value)}
              />
            </div>
            <div>
              <label style={{ fontSize: 13, color: 'var(--text-secondary)' }}>Price (USD)</label>
              <input
                className="input"
                value={price}
                placeholder="149.00"
                inputMode="decimal"
                onChange={(event) => setPrice(event.target.value)}
              />
            </div>
            <div>
              <label style={{ fontSize: 13, color: 'var(--text-secondary)' }}>Hint</label>
              <input
                className="input"
                value={hint}
                placeholder="A popular commuting choice"
                onChange={(event) => setHint(event.target.value)}
              />
            </div>
            <div>
              <label style={{ fontSize: 13, color: 'var(--text-secondary)' }}>Image URL</label>
              <input
                className="input"
                value={imageUrl}
                placeholder="https://…"
                onChange={(event) => setImageUrl(event.target.value)}
              />
            </div>
          </div>
          <button
            className="btn"
            style={{ marginTop: 12 }}
            disabled={!title.trim() || !price.trim() || create.isPending}
            onClick={() => create.mutate()}
          >
            Add product
          </button>
        </Card>
      ) : null}

      <DataTable<Row>
        rows={games.data}
        isLoading={games.isLoading}
        error={games.isError ? games.error : undefined}
        emptyTitle="No game products yet"
        emptyHint="Add some above, or run supabase/seed.sql."
        keyOf={(row) => row.id}
        columns={[
          {
            header: 'Product',
            render: (row) => (
              <>
                <div className="cell-main">{row.title}</div>
                {row.hint ? <div className="cell-sub">💡 {row.hint}</div> : null}
              </>
            ),
          },
          {
            header: 'Answer',
            render: (row) => (
              <span className="cell-main">{formatMoney(row.actual_price, row.currency)}</span>
            ),
          },
          {
            header: 'Difficulty',
            render: (row) => '⭐'.repeat(Math.max(1, Math.min(row.difficulty, 3))),
          },
          {
            header: 'Status',
            render: (row) =>
              row.is_active ? <Badge tone="green">In rotation</Badge> : <Badge>Retired</Badge>,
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
                  {row.is_active ? 'Retire' : 'Restore'}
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
