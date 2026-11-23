import { createMockSupabase, type MockSupabase } from '@/test-utils/mock-supabase';

let mock: MockSupabase;

jest.mock('@/lib/supabase', () => ({
  getSupabase: () => mock.client,
}));

import { combineAchievements, evaluateAchievements } from '../achievements';
import type { AchievementRow, UserAchievementRow } from '@/types/database';

const catalogue: AchievementRow[] = [
  {
    id: 'a1',
    code: 'first_vote',
    name: 'First Opinion',
    description: 'Voted once.',
    emoji: '👍',
    rule: { metric: 'votes_cast', gte: 1 },
    points: 10,
    is_active: true,
    sort_order: 1,
    created_at: '2026-01-01T00:00:00Z',
  },
  {
    id: 'a2',
    code: 'fifty_votes',
    name: 'Trusted Advisor',
    description: 'Voted fifty times.',
    emoji: '🏆',
    rule: { metric: 'votes_cast', gte: 50 },
    points: 50,
    is_active: true,
    sort_order: 2,
    created_at: '2026-01-01T00:00:00Z',
  },
  {
    id: 'a3',
    code: 'week_streak',
    name: 'Seven Day Streak',
    description: 'Opened the app seven days running.',
    emoji: '📅',
    // Deliberately references a metric nothing measures yet.
    rule: { metric: 'login_streak', gte: 7 },
    points: 35,
    is_active: true,
    sort_order: 3,
    created_at: '2026-01-01T00:00:00Z',
  },
];

const unlocked: UserAchievementRow[] = [
  { user_id: 'u1', achievement_id: 'a1', unlocked_at: '2026-02-01T00:00:00Z', progress: 1 },
];

describe('combineAchievements', () => {
  const combined = combineAchievements(catalogue, unlocked, { votes_cast: 12 });

  it('marks held achievements as unlocked with their date', () => {
    const first = combined.find((item) => item.id === 'a1')!;
    expect(first.unlocked).toBe(true);
    expect(first.unlockedAt).toBe('2026-02-01T00:00:00Z');
  });

  it('computes partial progress toward a locked achievement', () => {
    const second = combined.find((item) => item.id === 'a2')!;
    expect(second.unlocked).toBe(false);
    expect(second.current).toBe(12);
    expect(second.target).toBe(50);
    expect(second.progress).toBeCloseTo(12 / 50);
  });

  it('caps progress at 1 even when the metric overshoots', () => {
    const [over] = combineAchievements([catalogue[0]!], [], { votes_cast: 999 });
    expect(over!.progress).toBe(1);
  });

  it('reports null progress for a metric it cannot measure', () => {
    const third = combined.find((item) => item.id === 'a3')!;
    expect(third.progress).toBeNull();
    expect(third.current).toBeNull();
    // Crucially it is NOT shown as unlocked just because we cannot
    // measure it.
    expect(third.unlocked).toBe(false);
  });

  it('keeps the catalogue order', () => {
    expect(combined.map((item) => item.id)).toEqual(['a1', 'a2', 'a3']);
  });
});

describe('evaluateAchievements', () => {
  it('asks the server to award badges rather than inserting directly', async () => {
    mock = createMockSupabase({
      rpcResults: { evaluate_achievements: { data: [catalogue[1]], error: null } },
    });

    const newly = await evaluateAchievements();

    expect(mock.rpcCalls[0]!.name).toBe('evaluate_achievements');
    // The client must never write to user_achievements: there is no
    // INSERT policy for it, by design.
    expect(mock.tables).not.toContain('user_achievements');
    expect(newly).toHaveLength(1);
  });

  it('returns an empty array when nothing new was earned', async () => {
    mock = createMockSupabase({
      rpcResults: { evaluate_achievements: { data: null, error: null } },
    });

    await expect(evaluateAchievements()).resolves.toEqual([]);
  });
});
