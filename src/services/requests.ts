import { appConfig } from '@/constants/config';
import { getSupabase } from '@/lib/supabase';
import type {
  DecisionOutcome,
  PurchaseRequestRow,
  RequestVisibility,
  UrgencyLevel,
} from '@/types/database';
import type { FeedFilters, Page, RequestWithRelations } from '@/types/models';

/**
 * Columns selected for every request read.
 *
 * The embedded selects rely on the foreign keys declared in the
 * migrations; PostgREST resolves `author:profiles!...` from them. RLS
 * still applies to each embedded table, so a request whose author has
 * blocked the viewer simply returns no author row rather than leaking.
 */
const REQUEST_SELECT = `
  *,
  author:profiles!purchase_requests_author_id_fkey (
    id, username, display_name, avatar_url
  ),
  category:categories (
    id, slug, name, emoji, color
  ),
  images:purchase_images (
    id, storage_path, sort_order
  ),
  blindTally:blind_tallies (
    buy_votes, wait_votes
  )
` as const;

const PAGE_SIZE = appConfig.limits.feedPageSize;

type RawRequest = PurchaseRequestRow & {
  author: RequestWithRelations['author'];
  category: RequestWithRelations['category'];
  images: RequestWithRelations['images'] | null;
  blindTally?:
    | { buy_votes: number; wait_votes: number }
    | { buy_votes: number; wait_votes: number }[]
    | null;
};

/**
 * While a blind request is open its public tally columns are held at
 * zero so that nobody can read the result early (migration 0022). The
 * real numbers live in blind_tallies, which RLS reveals only to the
 * author, to people who have already voted, and once voting closes.
 *
 * So: if a tally row came back, the viewer is entitled to it, and we
 * put it where the rest of the app already looks. If it did not, the
 * zeros stand and the interface shows its "vote to reveal" state. The
 * client is not deciding anything here - the database already did.
 */
function normalise(row: RawRequest): RequestWithRelations {
  const embedded = Array.isArray(row.blindTally) ? row.blindTally[0] : row.blindTally;
  const tally = row.blind_voting && embedded ? embedded : null;

  const { blindTally: _discard, ...rest } = row;

  return {
    ...rest,
    buy_votes: tally ? tally.buy_votes : row.buy_votes,
    wait_votes: tally ? tally.wait_votes : row.wait_votes,
    images: [...(row.images ?? [])].sort((a, b) => a.sort_order - b.sort_order),
  };
}

/**
 * One page of the feed.
 *
 * Note what is NOT here: there is no "visibility = public" filter. The
 * can_view_request() RLS policy already decides what this user may see,
 * including followers-only and group posts. Duplicating that logic in
 * the client would be a second source of truth that could drift.
 */
export async function fetchRequestPage(
  filters: FeedFilters,
  page: number,
  viewerId: string | null,
): Promise<Page<RequestWithRelations>> {
  const supabase = getSupabase();
  const from = page * PAGE_SIZE;
  const to = from + PAGE_SIZE - 1;

  let query = supabase.from('purchase_requests').select(REQUEST_SELECT).eq('moderation', 'visible');

  if (filters.categoryId) query = query.eq('category_id', filters.categoryId);
  if (filters.groupId) query = query.eq('group_id', filters.groupId);
  if (filters.authorId) query = query.eq('author_id', filters.authorId);

  if (filters.search?.trim()) {
    const term = filters.search.trim().replace(/[%,]/g, '');
    query = query.or(`title.ilike.%${term}%,description.ilike.%${term}%`);
  }

  if (filters.scope === 'following' && viewerId) {
    const { data: following } = await supabase
      .from('follows')
      .select('followee_id')
      .eq('follower_id', viewerId);

    const ids = (following ?? []).map((row) => row.followee_id);
    // An empty "following" feed is a legitimate result, not everything.
    if (ids.length === 0) return { items: [], nextPage: null };
    query = query.in('author_id', ids);
  }

  if (filters.scope === 'mine' && viewerId) {
    query = query.eq('author_id', viewerId);
  }

  switch (filters.sort) {
    case 'active':
      // Open for voting: status is open and closes_at is in the future
      query = query
        .eq('status', 'open')
        .gt('closes_at', new Date().toISOString())
        .order('created_at', { ascending: false });
      break;
    case 'trending':
      // Approximates "hot": most-voted first, newest breaking ties.
      query = query
        .order('buy_votes', { ascending: false })
        .order('wait_votes', { ascending: false })
        .order('created_at', { ascending: false });
      break;
    case 'closing':
      query = query
        .eq('status', 'open')
        .gt('closes_at', new Date().toISOString())
        .order('closes_at', { ascending: true });
      break;
    case 'budget':
      // Items under 100 in price
      query = query.lte('price', 100).order('created_at', { ascending: false });
      break;
    case 'priciest':
      query = query.order('price', { ascending: false });
      break;
    case 'recent':
    default:
      query = query.order('created_at', { ascending: false });
      break;
  }

  const { data, error } = await query.range(from, to);
  if (error) throw error;

  const items = ((data as RawRequest[] | null) ?? []).map(normalise);
  const withViewerState = await attachViewerState(items, viewerId);

  return {
    items: withViewerState,
    nextPage: items.length === PAGE_SIZE ? page + 1 : null,
  };
}

/**
 * Adds "did I vote / did I save this" in two batched queries rather than
 * one per card, which is the difference between 2 requests and 20.
 */
async function attachViewerState(
  items: RequestWithRelations[],
  viewerId: string | null,
): Promise<RequestWithRelations[]> {
  if (!viewerId || items.length === 0) return items;

  const ids = items.map((item) => item.id);
  const supabase = getSupabase();

  const [votesResult, savesResult] = await Promise.all([
    supabase
      .from('votes')
      .select('request_id, choice')
      .eq('voter_id', viewerId)
      .in('request_id', ids),
    supabase
      .from('saved_requests')
      .select('request_id')
      .eq('user_id', viewerId)
      .in('request_id', ids),
  ]);

  const voteByRequest = new Map(
    (votesResult.data ?? []).map((row) => [row.request_id, row.choice]),
  );
  const savedIds = new Set((savesResult.data ?? []).map((row) => row.request_id));

  return items.map((item) => ({
    ...item,
    myVote: voteByRequest.get(item.id) ?? null,
    isSaved: savedIds.has(item.id),
  }));
}

export async function fetchRequestById(
  id: string,
  viewerId: string | null,
): Promise<RequestWithRelations | null> {
  const { data, error } = await getSupabase()
    .from('purchase_requests')
    .select(REQUEST_SELECT)
    .eq('id', id)
    .maybeSingle();

  if (error) throw error;
  if (!data) return null;

  const [withState] = await attachViewerState([normalise(data as RawRequest)], viewerId);
  return withState ?? null;
}

export async function fetchTrendingRequests(
  viewerId: string | null,
  limit = 6,
): Promise<RequestWithRelations[]> {
  const { data, error } = await getSupabase()
    .from('purchase_requests')
    .select(REQUEST_SELECT)
    .eq('moderation', 'visible')
    .eq('status', 'open')
    .order('buy_votes', { ascending: false })
    .order('created_at', { ascending: false })
    .limit(limit);

  if (error) throw error;
  return attachViewerState(((data as RawRequest[] | null) ?? []).map(normalise), viewerId);
}

export type CreateRequestInput = {
  title: string;
  description?: string | null;
  price: number;
  currency: string;
  budget?: number | null;
  categoryId?: string | null;
  reason: string;
  currentAlternative?: string | null;
  urgency: UrgencyLevel;
  visibility: RequestVisibility;
  groupId?: string | null;
  blindVoting: boolean;
  votingHours: number;
  /** Local file URIs from the image picker, uploaded before insert. */
  imageUris: string[];
};

/**
 * Creates a request and uploads its images.
 *
 * Order matters: the row is inserted first so the image paths can be
 * namespaced under its id. If an upload fails we keep the request and
 * report which images did not make it, rather than discarding
 * everything the user typed.
 */
export async function createRequest(
  input: CreateRequestInput,
  authorId: string,
): Promise<{ request: PurchaseRequestRow; failedImages: number }> {
  const supabase = getSupabase();

  const closesAt = new Date(Date.now() + input.votingHours * 3600_000).toISOString();

  const { data: request, error } = await supabase
    .from('purchase_requests')
    .insert({
      author_id: authorId,
      title: input.title.trim(),
      description: input.description?.trim() || null,
      price: input.price,
      currency: input.currency,
      budget: input.budget ?? null,
      category_id: input.categoryId ?? null,
      reason: input.reason.trim(),
      current_alternative: input.currentAlternative?.trim() || null,
      urgency: input.urgency,
      visibility: input.visibility,
      group_id: input.visibility === 'group' ? (input.groupId ?? null) : null,
      blind_voting: input.blindVoting,
      closes_at: closesAt,
    })
    .select('*')
    .single();

  if (error) throw error;

  let failedImages = 0;
  for (const [index, uri] of input.imageUris.entries()) {
    try {
      const path = await uploadRequestImage(uri, authorId, request.id, index);
      const { error: imageError } = await supabase.from('purchase_images').insert({
        request_id: request.id,
        storage_path: path,
        sort_order: index,
      });
      if (imageError) throw imageError;
    } catch (uploadError) {
      failedImages += 1;
      console.warn('[waitwallet] image upload failed', uploadError);
    }
  }

  return { request, failedImages };
}

/**
 * Uploads one image to the request-images bucket.
 *
 * The path always starts with the user's id because the storage policy
 * compares that first segment to auth.uid(). Changing this convention
 * breaks uploads.
 */
export async function uploadRequestImage(
  uri: string,
  userId: string,
  requestId: string,
  index: number,
): Promise<string> {
  const response = await fetch(uri);
  if (!response.ok) throw new Error(`Could not read the selected image (${response.status}).`);

  const blob = await response.blob();
  const contentType = blob.type || 'image/jpeg';
  const extension = contentType.includes('png')
    ? 'png'
    : contentType.includes('webp')
      ? 'webp'
      : 'jpg';

  const path = `${userId}/${requestId}/${index}.${extension}`;
  const arrayBuffer = await new Response(blob).arrayBuffer();

  const { error } = await getSupabase()
    .storage.from('request-images')
    .upload(path, arrayBuffer, { contentType, upsert: true });

  if (error) throw error;
  return path;
}

export type UpdateRequestInput = Partial<
  Pick<
    CreateRequestInput,
    | 'title'
    | 'description'
    | 'price'
    | 'currency'
    | 'budget'
    | 'reason'
    | 'currentAlternative'
    | 'urgency'
    | 'categoryId'
  >
>;

export async function updateRequest(
  id: string,
  input: UpdateRequestInput,
): Promise<PurchaseRequestRow> {
  const patch: Partial<PurchaseRequestRow> = {};
  if (input.title !== undefined) patch.title = input.title.trim();
  if (input.description !== undefined) patch.description = input.description?.trim() || null;
  if (input.price !== undefined) patch.price = input.price;
  if (input.currency !== undefined) patch.currency = input.currency;
  if (input.budget !== undefined) patch.budget = input.budget;
  if (input.reason !== undefined) patch.reason = input.reason.trim();
  if (input.currentAlternative !== undefined) {
    patch.current_alternative = input.currentAlternative?.trim() || null;
  }
  if (input.urgency !== undefined) patch.urgency = input.urgency;
  if (input.categoryId !== undefined) patch.category_id = input.categoryId;

  const { data, error } = await getSupabase()
    .from('purchase_requests')
    .update(patch)
    .eq('id', id)
    .select('*')
    .single();

  if (error) throw error;
  return data;
}

/**
 * Close voting early, without deleting anything.
 *
 * The softer counterpart to deleting: the author has made up their
 * mind, or the thing sold out, and there is no point collecting more
 * votes. Everything said so far is preserved and the author can still
 * record what they decided.
 *
 * `status` is deliberately not one of the columns the guard trigger
 * protects, so the author's own UPDATE policy is enough — no RPC
 * needed.
 */
export async function closeRequestEarly(id: string): Promise<PurchaseRequestRow> {
  const { data, error } = await getSupabase()
    .from('purchase_requests')
    .update({ status: 'closed' })
    .eq('id', id)
    .eq('status', 'open')
    .select('*')
    .maybeSingle();

  if (error) throw error;

  // RLS and the status filter both refuse by matching nothing.
  if (!data) {
    throw new Error('That request could not be closed. It may already be closed, or not yours.');
  }
  return data;
}

/**
 * Deletes a request and the images that belong to it.
 *
 * Two things the obvious one-liner gets wrong:
 *
 *   * RLS refuses a delete by matching no rows, not by raising, so a
 *     bare delete reports success when someone deletes a request that
 *     is not theirs. We ask for the deleted ids back and treat an empty
 *     result as the refusal it is.
 *   * A Postgres cascade removes the purchase_images ROWS but cannot
 *     reach into Storage, so the uploaded bytes would linger in the
 *     bucket forever. We read the paths first and sweep them after.
 *
 * The row goes first on purpose. If the delete is refused we must not
 * have already destroyed the images of a request that still exists.
 */
export async function deleteRequest(id: string): Promise<void> {
  const supabase = getSupabase();

  const { data: images } = await supabase
    .from('purchase_images')
    .select('storage_path')
    .eq('request_id', id);

  const { data: deleted, error } = await supabase
    .from('purchase_requests')
    .delete()
    .eq('id', id)
    .select('id');

  if (error) throw error;
  if (!deleted || deleted.length === 0) {
    throw new Error('That request could not be deleted. It may already be gone, or not yours.');
  }

  const paths = (images ?? []).map((image) => image.storage_path).filter(Boolean);
  if (paths.length > 0) {
    // Best effort. The request is already gone, so failing here leaves
    // orphaned bytes, not a broken record - not worth failing the call.
    const { error: sweepError } = await supabase.storage.from('request-images').remove(paths);
    if (sweepError) {
      console.warn('[waitwallet] could not remove stored images', sweepError.message);
    }
  }
}

/** The author's final call. Goes through the RPC so only they can set it. */
export async function recordDecision(
  requestId: string,
  decision: DecisionOutcome,
  note?: string,
): Promise<PurchaseRequestRow> {
  const { data, error } = await getSupabase().rpc('record_decision', {
    p_request_id: requestId,
    p_decision: decision,
    p_note: note ?? null,
  });

  if (error) throw error;
  return data as unknown as PurchaseRequestRow;
}

export async function fetchCategories() {
  const { data, error } = await getSupabase()
    .from('categories')
    .select('id, slug, name, emoji, color, sort_order')
    .eq('is_active', true)
    .order('sort_order', { ascending: true });

  if (error) throw error;
  return data ?? [];
}
