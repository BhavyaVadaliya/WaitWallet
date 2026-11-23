import { CATEGORY_FALLBACKS, DEFAULT_CATEGORY_EMOJI } from '@/constants';
import { getSupabase } from '@/lib/supabase';
import type { InsightsSummary } from '@/types/models';

/**
 * Spending insights.
 *
 * A deliberate distinction runs through this whole module:
 *
 *   recordedSpend    - the asking price of requests the user marked as
 *                      "I bought it". Still only what they TOLD us, not
 *                      a verified transaction. WaitWallet has no access
 *                      to anyone's bank.
 *
 *   estimatedAvoided - the asking price of requests marked "I skipped
 *                      it". This is an ESTIMATE of spending avoided. The
 *                      user may have bought a cheaper alternative, or
 *                      bought it later, or never would have bought it.
 *
 * Neither number may be presented as verified financial savings. The UI
 * labels both accordingly, and the copy lives next to the figure rather
 * than in a footnote.
 */
export async function fetchInsights(
  userId: string,
  preferredCurrency: string,
): Promise<InsightsSummary> {
  const { data, error } = await getSupabase()
    .from('purchase_requests')
    .select(
      `id, price, currency, status, decision, decided_at, created_at, category_id,
       category:categories (id, slug, name, emoji)`,
    )
    .eq('author_id', userId)
    .order('created_at', { ascending: false });

  if (error) throw error;

  const rows = data ?? [];

  let purchased = 0;
  let notPurchased = 0;
  let considering = 0;
  let openRequests = 0;
  let estimatedAvoided = 0;
  let recordedSpend = 0;
  let waitHoursTotal = 0;
  let waitHoursCount = 0;

  const categoryBuckets = new Map<
    string,
    { categoryId: string | null; label: string; emoji: string; count: number; amount: number }
  >();
  const monthBuckets = new Map<string, { purchased: number; notPurchased: number }>();

  for (const row of rows) {
    const category = row.category as unknown as {
      id: string;
      slug: string;
      name: string;
      emoji: string;
    } | null;

    // Mixed currencies cannot be summed honestly. Only rows in the
    // user's preferred currency contribute to the money totals; the
    // counts still include everything.
    const sameCurrency = row.currency === preferredCurrency;
    const amount = sameCurrency ? Number(row.price) : 0;

    if (row.status === 'open') openRequests += 1;

    switch (row.decision) {
      case 'purchased':
        purchased += 1;
        recordedSpend += amount;
        break;
      case 'not_purchased':
        notPurchased += 1;
        estimatedAvoided += amount;
        break;
      case 'considering':
        considering += 1;
        break;
      default:
        break;
    }

    if (row.decision && row.decided_at) {
      const hours =
        (new Date(row.decided_at).getTime() - new Date(row.created_at).getTime()) / 3_600_000;
      if (Number.isFinite(hours) && hours >= 0) {
        waitHoursTotal += hours;
        waitHoursCount += 1;
      }
    }

    if (row.decision === 'purchased' || row.decision === 'not_purchased') {
      const key = category?.slug ?? row.category_id ?? 'other';
      const fallback = CATEGORY_FALLBACKS[key];
      const bucket = categoryBuckets.get(key) ?? {
        categoryId: row.category_id,
        label: category?.name ?? fallback?.label ?? 'Other',
        emoji: category?.emoji ?? fallback?.emoji ?? DEFAULT_CATEGORY_EMOJI,
        count: 0,
        amount: 0,
      };
      bucket.count += 1;
      bucket.amount += amount;
      categoryBuckets.set(key, bucket);

      const month = row.created_at.slice(0, 7);
      const monthBucket = monthBuckets.get(month) ?? { purchased: 0, notPurchased: 0 };
      if (row.decision === 'purchased') monthBucket.purchased += 1;
      else monthBucket.notPurchased += 1;
      monthBuckets.set(month, monthBucket);
    }
  }

  return {
    totalDecisions: purchased + notPurchased + considering,
    purchased,
    notPurchased,
    considering,
    openRequests,
    estimatedAvoided,
    recordedSpend,
    currency: preferredCurrency,
    byCategory: [...categoryBuckets.values()].sort(
      (a, b) => b.amount - a.amount || b.count - a.count,
    ),
    byMonth: [...monthBuckets.entries()]
      .map(([month, value]) => ({ month, ...value }))
      .sort((a, b) => a.month.localeCompare(b.month))
      .slice(-6),
    averageWaitHours: waitHoursCount > 0 ? waitHoursTotal / waitHoursCount : null,
  };
}

/** Decision history, newest first, for the dedicated screen. */
export async function fetchDecisionHistory(userId: string) {
  const { data, error } = await getSupabase()
    .from('purchase_requests')
    .select(
      `id, title, price, currency, decision, decided_at, decision_note, created_at,
       buy_votes, wait_votes,
       category:categories (id, slug, name, emoji, color),
       images:purchase_images (id, storage_path, sort_order)`,
    )
    .eq('author_id', userId)
    .not('decision', 'is', null)
    .order('decided_at', { ascending: false });

  if (error) throw error;
  return data ?? [];
}
