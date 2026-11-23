import { appConfig } from '@/constants/config';
import { getSupabase } from '@/lib/supabase';
import type { GameScoreRow, Json, PriceGameRow } from '@/types/database';
import type { AuthorSummary } from '@/types/models';

export type GameRound = {
  game: PriceGameRow;
  guess: number | null;
};

export type ScoredRound = {
  game_id: string;
  title: string;
  guess: number;
  actual: number;
  currency: string;
  points: number;
};

/**
 * Picks the products for one run.
 *
 * Postgres has no cheap "random N rows" that also respects RLS well, so
 * we over-fetch a recent window and shuffle client-side. The answer key
 * is only used for display after a guess is locked in; the score itself
 * is recomputed on the server.
 */
export async function fetchGameRound(count = appConfig.limits.gameRounds): Promise<PriceGameRow[]> {
  const { data, error } = await getSupabase()
    .from('price_games')
    .select('*')
    .eq('is_active', true)
    .limit(Math.max(count * 4, 24));

  if (error) throw error;

  const pool = [...(data ?? [])];
  if (pool.length === 0) return [];

  // Fisher-Yates.
  for (let i = pool.length - 1; i > 0; i -= 1) {
    const j = Math.floor(Math.random() * (i + 1));
    const a = pool[i]!;
    const b = pool[j]!;
    pool[i] = b;
    pool[j] = a;
  }

  return pool.slice(0, count);
}

/**
 * Submits a completed run.
 *
 * Only the guesses are sent. The server looks up each product's seeded
 * price and computes the score itself, so a modified client cannot post
 * a perfect score.
 */
export async function submitGameRun(
  rounds: { gameId: string; guess: number }[],
  isDaily: boolean,
): Promise<GameScoreRow> {
  const payload = rounds.map((round) => ({
    game_id: round.gameId,
    guess: Number.isFinite(round.guess) ? round.guess : 0,
  }));

  const { data, error } = await getSupabase().rpc('submit_game_run', {
    p_rounds: payload as unknown as Json,
    p_is_daily: isDaily,
  });

  if (error) throw error;
  return data as unknown as GameScoreRow;
}

/** Parses the scored rounds the server stored back on the run. */
export function parseScoredRounds(value: Json): ScoredRound[] {
  if (!Array.isArray(value)) return [];
  return value.filter(
    (item): item is ScoredRound => typeof item === 'object' && item !== null && 'game_id' in item,
  );
}

export async function fetchGameHistory(userId: string, limit = 20): Promise<GameScoreRow[]> {
  const { data, error } = await getSupabase()
    .from('game_scores')
    .select('*')
    .eq('user_id', userId)
    .order('created_at', { ascending: false })
    .limit(limit);

  if (error) throw error;
  return data ?? [];
}

export type LeaderboardPeriod = 'today' | 'week' | 'all';

export type LeaderboardEntry = {
  rank: number;
  score: number;
  accuracy: number | null;
  playedOn: string;
  player: AuthorSummary | null;
};

/**
 * Leaderboard for a period.
 *
 * A player appears once, with their best run in the window. We sort and
 * de-duplicate client-side because the free tier has no materialised
 * view - at the scale a leaderboard is interesting (top 50) that is
 * cheaper than maintaining one.
 */
export async function fetchLeaderboard(
  period: LeaderboardPeriod,
  limit = 50,
): Promise<LeaderboardEntry[]> {
  let query = getSupabase()
    .from('game_scores')
    .select(
      `score, accuracy, played_on, user_id,
       player:profiles!game_scores_user_id_fkey (id, username, display_name, avatar_url)`,
    )
    .order('score', { ascending: false })
    .limit(limit * 4);

  const today = new Date();
  if (period === 'today') {
    query = query.eq('played_on', today.toISOString().slice(0, 10));
  } else if (period === 'week') {
    const weekAgo = new Date(today.getTime() - 7 * 86_400_000);
    query = query.gte('played_on', weekAgo.toISOString().slice(0, 10));
  }

  const { data, error } = await query;
  if (error) throw error;

  const bestByUser = new Map<string, LeaderboardEntry>();

  for (const row of data ?? []) {
    const existing = bestByUser.get(row.user_id);
    if (!existing || row.score > existing.score) {
      bestByUser.set(row.user_id, {
        rank: 0,
        score: row.score,
        accuracy: row.accuracy,
        playedOn: row.played_on,
        player: row.player as unknown as AuthorSummary | null,
      });
    }
  }

  return [...bestByUser.values()]
    .sort((a, b) => b.score - a.score)
    .slice(0, limit)
    .map((entry, index) => ({ ...entry, rank: index + 1 }));
}

/** Whether the user has already played today's daily challenge. */
export async function hasPlayedDaily(userId: string): Promise<boolean> {
  const today = new Date().toISOString().slice(0, 10);

  const { count, error } = await getSupabase()
    .from('game_scores')
    .select('id', { count: 'exact', head: true })
    .eq('user_id', userId)
    .eq('played_on', today)
    .eq('is_daily', true);

  if (error) throw error;
  return (count ?? 0) > 0;
}

/** Client-side preview of the score, matching the server's formula. */
export function previewPoints(guess: number, actual: number): number {
  if (!Number.isFinite(guess) || actual <= 0) return 0;
  const error = Math.min(Math.abs(guess - actual) / actual, 1);
  return Math.max(0, Math.round((1 - error) * 100));
}
