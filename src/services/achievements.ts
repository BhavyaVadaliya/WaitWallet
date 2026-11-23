import { getSupabase } from '@/lib/supabase';
import type { AchievementRow, Json, UserAchievementRow } from '@/types/database';

export type AchievementMetrics = Record<string, number>;

export type AchievementWithState = AchievementRow & {
  unlocked: boolean;
  unlockedAt: string | null;
  /** 0-1. Null when the rule references a metric we cannot measure. */
  progress: number | null;
  current: number | null;
  target: number | null;
};

export async function fetchAchievementCatalogue(): Promise<AchievementRow[]> {
  const { data, error } = await getSupabase()
    .from('achievements')
    .select('*')
    .eq('is_active', true)
    .order('sort_order', { ascending: true });

  if (error) throw error;
  return data ?? [];
}

export async function fetchMyAchievements(userId: string): Promise<UserAchievementRow[]> {
  const { data, error } = await getSupabase()
    .from('user_achievements')
    .select('*')
    .eq('user_id', userId);

  if (error) throw error;
  return data ?? [];
}

export async function fetchAchievementMetrics(): Promise<AchievementMetrics> {
  const { data, error } = await getSupabase().rpc('achievement_metrics', {});
  if (error) throw error;

  const raw = (data ?? {}) as Record<string, unknown>;
  const metrics: AchievementMetrics = {};
  for (const [key, value] of Object.entries(raw)) {
    const parsed = Number(value);
    if (Number.isFinite(parsed)) metrics[key] = parsed;
  }
  return metrics;
}

/**
 * Asks the server to award anything newly earned.
 *
 * The client cannot insert into user_achievements - there is no policy
 * for it - so this RPC is the only route. It returns just the badges
 * unlocked by this call, which is what the UI celebrates.
 */
export async function evaluateAchievements(): Promise<AchievementRow[]> {
  const { data, error } = await getSupabase().rpc('evaluate_achievements', {});
  if (error) throw error;
  return (data as AchievementRow[] | null) ?? [];
}

function ruleOf(rule: Json): { metric: string | null; target: number | null } {
  if (typeof rule !== 'object' || rule === null || Array.isArray(rule)) {
    return { metric: null, target: null };
  }
  const record = rule as Record<string, Json | undefined>;
  const metric = typeof record.metric === 'string' ? record.metric : null;
  const target = typeof record.gte === 'number' ? record.gte : Number(record.gte ?? NaN);
  return { metric, target: Number.isFinite(target) ? target : null };
}

/** Joins the catalogue, the user's unlocks and the live metrics. */
export function combineAchievements(
  catalogue: AchievementRow[],
  unlocked: UserAchievementRow[],
  metrics: AchievementMetrics,
): AchievementWithState[] {
  const unlockedById = new Map(unlocked.map((row) => [row.achievement_id, row]));

  return catalogue.map((achievement) => {
    const mine = unlockedById.get(achievement.id);
    const { metric, target } = ruleOf(achievement.rule);
    const current = metric !== null ? (metrics[metric] ?? null) : null;

    return {
      ...achievement,
      unlocked: Boolean(mine),
      unlockedAt: mine?.unlocked_at ?? null,
      current,
      target,
      progress:
        current !== null && target !== null && target > 0 ? Math.min(current / target, 1) : null,
    };
  });
}
