import { getSupabase } from '@/lib/supabase';
import type { PurchaseAlternativeRow } from '@/types/database';
import type { AuthorSummary } from '@/types/models';

/**
 * Community-suggested alternatives.
 *
 * Distinct from `purchase_requests.current_alternative`, which is the
 * author's own note about what they are using today. This is other
 * people saying "here is a cheaper option" — often the most useful
 * thing a request receives, more than the vote itself.
 */
export type AlternativeWithMeta = PurchaseAlternativeRow & {
  suggester: AuthorSummary | null;
  upvotedByMe: boolean;
};

export async function fetchAlternatives(
  requestId: string,
  viewerId: string | null,
): Promise<AlternativeWithMeta[]> {
  const supabase = getSupabase();

  const { data, error } = await supabase
    .from('purchase_alternatives')
    .select(
      `*, suggester:profiles!purchase_alternatives_suggested_by_fkey (
         id, username, display_name, avatar_url
       )`,
    )
    .eq('request_id', requestId)
    .order('upvotes', { ascending: false })
    .order('created_at', { ascending: false });

  if (error) throw error;

  const rows = (data ?? []) as unknown as (PurchaseAlternativeRow & {
    suggester: AuthorSummary | null;
  })[];

  if (rows.length === 0) return [];

  // One batched query for the viewer's upvotes rather than one per row.
  let mine = new Set<string>();
  if (viewerId) {
    const { data: votes } = await supabase
      .from('alternative_upvotes')
      .select('alternative_id')
      .eq('user_id', viewerId)
      .in(
        'alternative_id',
        rows.map((r) => r.id),
      );
    mine = new Set((votes ?? []).map((v) => v.alternative_id));
  }

  return rows.map((row) => ({ ...row, upvotedByMe: mine.has(row.id) }));
}

export type SuggestAlternativeInput = {
  requestId: string;
  suggestedBy: string;
  title: string;
  url?: string | null;
  price?: number | null;
  currency?: string | null;
  note?: string | null;
};

export async function suggestAlternative(
  input: SuggestAlternativeInput,
): Promise<PurchaseAlternativeRow> {
  // The CHECK constraint requires price and currency to travel
  // together, so normalise a half-filled pair to neither.
  const hasPrice =
    input.price !== null && input.price !== undefined && Number.isFinite(input.price);

  const { data, error } = await getSupabase()
    .from('purchase_alternatives')
    .insert({
      request_id: input.requestId,
      suggested_by: input.suggestedBy,
      title: input.title.trim(),
      url: input.url?.trim() || null,
      price: hasPrice ? input.price! : null,
      currency: hasPrice ? (input.currency ?? 'USD') : null,
      note: input.note?.trim() || null,
    })
    .select('*')
    .single();

  if (error) throw error;
  return data;
}

/**
 * Upvoting is an insert or delete on a composite-key table, so a double
 * tap cannot produce two upvotes — the primary key rejects it.
 */
export async function toggleAlternativeUpvote(
  alternativeId: string,
  userId: string,
  currentlyUpvoted: boolean,
): Promise<boolean> {
  const supabase = getSupabase();

  if (currentlyUpvoted) {
    const { error } = await supabase
      .from('alternative_upvotes')
      .delete()
      .eq('alternative_id', alternativeId)
      .eq('user_id', userId);
    if (error) throw error;
    return false;
  }

  const { error } = await supabase
    .from('alternative_upvotes')
    .insert({ alternative_id: alternativeId, user_id: userId });

  // Already upvoted: treat as success rather than surfacing a duplicate.
  if (error && error.code !== '23505') throw error;
  return true;
}

export async function deleteAlternative(id: string): Promise<void> {
  const { data, error } = await getSupabase()
    .from('purchase_alternatives')
    .delete()
    .eq('id', id)
    .select('id');

  if (error) throw error;

  // RLS refuses by matching no rows, so an empty result is a refusal.
  if (!data || data.length === 0) {
    throw new Error('That suggestion is not yours to remove.');
  }
}
