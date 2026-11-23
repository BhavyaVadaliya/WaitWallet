import { useQuery } from '@tanstack/react-query';

import { Banner, Card, ErrorBox, Loading, PageHead, Stat } from '@/components/ui';
import { supabase } from '@/lib/supabase';

type RequestRow = {
  created_at: string;
  decision: string | null;
  status: string;
  buy_votes: number;
  wait_votes: number;
  category_id: string | null;
};

/**
 * Analytics are computed with plain queries rather than a warehouse.
 * On the free tier that is the honest trade: it stays accurate and
 * costs nothing, at the price of scanning a bounded recent window.
 */
async function loadAnalytics() {
  const [requestsResult, categoriesResult, gamesResult, usersResult] = await Promise.all([
    supabase
      .from('purchase_requests')
      .select('created_at, decision, status, buy_votes, wait_votes, category_id')
      .order('created_at', { ascending: false })
      .limit(2000),
    supabase.from('categories').select('id, name, emoji'),
    supabase.from('game_scores').select('score, accuracy').limit(1000),
    supabase
      .from('profiles')
      .select('created_at')
      .order('created_at', { ascending: false })
      .limit(2000),
  ]);

  if (requestsResult.error) throw requestsResult.error;

  const requests = (requestsResult.data ?? []) as RequestRow[];
  const categories = categoriesResult.data ?? [];
  const games = gamesResult.data ?? [];
  const users = usersResult.data ?? [];

  const decided = requests.filter((row) => row.decision !== null);
  const purchased = decided.filter((row) => row.decision === 'purchased').length;
  const skipped = decided.filter((row) => row.decision === 'not_purchased').length;

  const totalBuy = requests.reduce((sum, row) => sum + row.buy_votes, 0);
  const totalWait = requests.reduce((sum, row) => sum + row.wait_votes, 0);

  const categoryNames = new Map(categories.map((c) => [c.id, `${c.emoji} ${c.name}`]));
  const byCategory = new Map<string, number>();
  for (const row of requests) {
    const key = row.category_id ? (categoryNames.get(row.category_id) ?? 'Other') : 'Uncategorised';
    byCategory.set(key, (byCategory.get(key) ?? 0) + 1);
  }

  const byMonth = new Map<string, number>();
  for (const row of requests) {
    const month = row.created_at.slice(0, 7);
    byMonth.set(month, (byMonth.get(month) ?? 0) + 1);
  }

  const signupsByMonth = new Map<string, number>();
  for (const row of users) {
    const month = row.created_at.slice(0, 7);
    signupsByMonth.set(month, (signupsByMonth.get(month) ?? 0) + 1);
  }

  return {
    sampled: requests.length,
    decided: decided.length,
    purchased,
    skipped,
    totalBuy,
    totalWait,
    averageGameScore:
      games.length > 0 ? games.reduce((sum, g) => sum + g.score, 0) / games.length : 0,
    gamesPlayed: games.length,
    byCategory: [...byCategory.entries()].sort((a, b) => b[1] - a[1]).slice(0, 10),
    byMonth: [...byMonth.entries()].sort((a, b) => a[0].localeCompare(b[0])).slice(-8),
    signupsByMonth: [...signupsByMonth.entries()]
      .sort((a, b) => a[0].localeCompare(b[0]))
      .slice(-8),
  };
}

function BarList({ rows }: { rows: [string, number][] }) {
  const max = Math.max(1, ...rows.map(([, value]) => value));

  return (
    <div>
      {rows.map(([label, value]) => (
        <div className="bar-row" key={label}>
          <div className="bar-label" title={label}>
            {label}
          </div>
          <div className="bar-track">
            <div className="bar-fill" style={{ width: `${(value / max) * 100}%` }} />
          </div>
          <div className="bar-value">{value}</div>
        </div>
      ))}
    </div>
  );
}

export function Analytics() {
  const analytics = useQuery({ queryKey: ['analytics'], queryFn: loadAnalytics });

  if (analytics.isLoading) return <Loading label="Crunching numbers…" />;
  if (analytics.isError) return <ErrorBox error={analytics.error} />;

  const data = analytics.data!;
  const skipRate = data.decided > 0 ? Math.round((data.skipped / data.decided) * 100) : 0;
  const totalVotes = data.totalBuy + data.totalWait;
  const buyShare = totalVotes > 0 ? Math.round((data.totalBuy / totalVotes) * 100) : 0;

  return (
    <>
      <PageHead
        title="Analytics"
        emoji="📈"
        subtitle={`Computed from the most recent ${data.sampled} requests`}
      />

      <Banner tone="info" title="Computed live, not warehoused">
        These figures come from ordinary queries over a recent window, so they are exact for that
        window and cost nothing to run. They are not a billing or accounting source.
      </Banner>

      <div className="grid grid-4" style={{ marginBottom: 20 }}>
        <Stat
          label="Community skip rate"
          value={`${skipRate}%`}
          hint={`${data.skipped} of ${data.decided} decided requests ended in not buying`}
        />
        <Stat
          label="Vote split"
          value={`${buyShare}% buy`}
          hint={`${data.totalBuy} buy · ${data.totalWait} wait`}
        />
        <Stat
          label="Decisions recorded"
          value={data.decided}
          hint={`of ${data.sampled} requests`}
        />
        <Stat
          label="Average game score"
          value={Math.round(data.averageGameScore)}
          hint={`${data.gamesPlayed} runs sampled`}
        />
      </div>

      <div className="grid grid-2">
        <Card>
          <h3 style={{ marginBottom: 14 }}>🗂️ Requests by category</h3>
          {data.byCategory.length === 0 ? (
            <div style={{ color: 'var(--text-secondary)' }}>No data yet.</div>
          ) : (
            <BarList rows={data.byCategory} />
          )}
        </Card>

        <Card>
          <h3 style={{ marginBottom: 14 }}>📅 Requests per month</h3>
          {data.byMonth.length === 0 ? (
            <div style={{ color: 'var(--text-secondary)' }}>No data yet.</div>
          ) : (
            <BarList rows={data.byMonth} />
          )}
        </Card>

        <Card>
          <h3 style={{ marginBottom: 14 }}>👥 Sign-ups per month</h3>
          {data.signupsByMonth.length === 0 ? (
            <div style={{ color: 'var(--text-secondary)' }}>No data yet.</div>
          ) : (
            <BarList rows={data.signupsByMonth} />
          )}
        </Card>

        <Card>
          <h3 style={{ marginBottom: 14 }}>⚖️ Buy versus wait</h3>
          <div className="bar-row">
            <div className="bar-label">👍 Buy</div>
            <div className="bar-track">
              <div className="bar-fill" style={{ width: `${buyShare}%` }} />
            </div>
            <div className="bar-value">{data.totalBuy}</div>
          </div>
          <div className="bar-row">
            <div className="bar-label">⏳ Wait</div>
            <div className="bar-track">
              <div
                className="bar-fill"
                style={{ width: `${100 - buyShare}%`, background: 'var(--amber)' }}
              />
            </div>
            <div className="bar-value">{data.totalWait}</div>
          </div>
          <p
            style={{ color: 'var(--text-secondary)', fontSize: 13, marginTop: 12, marginBottom: 0 }}
          >
            A community that always says buy is not giving useful advice. A healthy split sits
            somewhere in the middle.
          </p>
        </Card>
      </div>
    </>
  );
}
