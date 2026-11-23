import { getSupabase } from '@/lib/supabase';
import type { ProfileRow, ReportTarget } from '@/types/database';
import type { AuthorSummary, RequestWithRelations } from '@/types/models';

const PROFILE_SUMMARY = 'id, username, display_name, avatar_url' as const;

// ---------------------------------------------------------------------
// Profiles
// ---------------------------------------------------------------------

export async function fetchProfile(userId: string): Promise<ProfileRow | null> {
  const { data, error } = await getSupabase()
    .from('profiles')
    .select('*')
    .eq('id', userId)
    .maybeSingle();

  if (error) throw error;
  return data ?? null;
}

export async function fetchProfileByUsername(username: string): Promise<ProfileRow | null> {
  const { data, error } = await getSupabase()
    .from('profiles')
    .select('*')
    .eq('username', username)
    .maybeSingle();

  if (error) throw error;
  return data ?? null;
}

export type UpdateProfileInput = Partial<
  Pick<
    ProfileRow,
    | 'display_name'
    | 'bio'
    | 'country_code'
    | 'default_currency'
    | 'visibility'
    | 'avatar_url'
    | 'onboarding_done'
  >
> & { username?: string };

export async function updateProfile(
  userId: string,
  input: UpdateProfileInput,
): Promise<ProfileRow> {
  const { data, error } = await getSupabase()
    .from('profiles')
    .update(input)
    .eq('id', userId)
    .select('*')
    .single();

  if (error) throw error;
  return data;
}

/** Uploads an avatar and returns its storage path. */
export async function uploadAvatar(uri: string, userId: string): Promise<string> {
  const response = await fetch(uri);
  if (!response.ok) throw new Error('Could not read the selected image.');

  const blob = await response.blob();
  const contentType = blob.type || 'image/jpeg';
  const extension = contentType.includes('png') ? 'png' : 'jpg';
  // A timestamp in the name busts any cached copy of the old avatar.
  const path = `${userId}/avatar-${Date.now()}.${extension}`;
  const arrayBuffer = await new Response(blob).arrayBuffer();

  const { error } = await getSupabase()
    .storage.from('avatars')
    .upload(path, arrayBuffer, { contentType, upsert: true });

  if (error) throw error;
  return path;
}

export async function searchProfiles(term: string, limit = 20): Promise<AuthorSummary[]> {
  const clean = term.trim().replace(/[%,]/g, '');
  if (clean.length < 2) return [];

  const { data, error } = await getSupabase()
    .from('profiles')
    .select(PROFILE_SUMMARY)
    .or(`username.ilike.%${clean}%,display_name.ilike.%${clean}%`)
    .limit(limit);

  if (error) throw error;
  return (data as AuthorSummary[] | null) ?? [];
}

// ---------------------------------------------------------------------
// Follows
// ---------------------------------------------------------------------

export async function isFollowing(followerId: string, followeeId: string): Promise<boolean> {
  const { count, error } = await getSupabase()
    .from('follows')
    .select('follower_id', { count: 'exact', head: true })
    .eq('follower_id', followerId)
    .eq('followee_id', followeeId);

  if (error) throw error;
  return (count ?? 0) > 0;
}

export async function toggleFollow(
  followerId: string,
  followeeId: string,
  currentlyFollowing: boolean,
): Promise<boolean> {
  const supabase = getSupabase();

  if (currentlyFollowing) {
    const { error } = await supabase
      .from('follows')
      .delete()
      .eq('follower_id', followerId)
      .eq('followee_id', followeeId);
    if (error) throw error;
    return false;
  }

  const { error } = await supabase
    .from('follows')
    .insert({ follower_id: followerId, followee_id: followeeId });

  if (error && error.code !== '23505') throw error;
  return true;
}

export async function fetchFollowers(userId: string): Promise<AuthorSummary[]> {
  const { data, error } = await getSupabase()
    .from('follows')
    .select(`profile:profiles!follows_follower_id_fkey (${PROFILE_SUMMARY})`)
    .eq('followee_id', userId)
    .order('created_at', { ascending: false })
    .limit(100);

  if (error) throw error;
  return (data ?? [])
    .map((row) => row.profile as unknown as AuthorSummary | null)
    .filter((p): p is AuthorSummary => p !== null);
}

export async function fetchFollowing(userId: string): Promise<AuthorSummary[]> {
  const { data, error } = await getSupabase()
    .from('follows')
    .select(`profile:profiles!follows_followee_id_fkey (${PROFILE_SUMMARY})`)
    .eq('follower_id', userId)
    .order('created_at', { ascending: false })
    .limit(100);

  if (error) throw error;
  return (data ?? [])
    .map((row) => row.profile as unknown as AuthorSummary | null)
    .filter((p): p is AuthorSummary => p !== null);
}

// ---------------------------------------------------------------------
// Blocking
// ---------------------------------------------------------------------

export async function blockUser(blockerId: string, blockedId: string, reason?: string) {
  const { error } = await getSupabase()
    .from('blocks')
    .insert({ blocker_id: blockerId, blocked_id: blockedId, reason: reason ?? null });

  if (error && error.code !== '23505') throw error;
}

export async function unblockUser(blockerId: string, blockedId: string) {
  const { error } = await getSupabase()
    .from('blocks')
    .delete()
    .eq('blocker_id', blockerId)
    .eq('blocked_id', blockedId);

  if (error) throw error;
}

export async function fetchBlockedUsers(userId: string) {
  const { data, error } = await getSupabase()
    .from('blocks')
    .select(`created_at, reason, profile:profiles!blocks_blocked_id_fkey (${PROFILE_SUMMARY})`)
    .eq('blocker_id', userId)
    .order('created_at', { ascending: false });

  if (error) throw error;
  return (data ?? []).map((row) => ({
    created_at: row.created_at,
    reason: row.reason,
    profile: row.profile as unknown as AuthorSummary | null,
  }));
}

// ---------------------------------------------------------------------
// Saved requests (wishlist)
// ---------------------------------------------------------------------

export async function toggleSaved(
  userId: string,
  requestId: string,
  currentlySaved: boolean,
): Promise<boolean> {
  const supabase = getSupabase();

  if (currentlySaved) {
    const { error } = await supabase
      .from('saved_requests')
      .delete()
      .eq('user_id', userId)
      .eq('request_id', requestId);
    if (error) throw error;
    return false;
  }

  const { error } = await supabase
    .from('saved_requests')
    .insert({ user_id: userId, request_id: requestId });

  if (error && error.code !== '23505') throw error;
  return true;
}

export async function fetchSavedRequests(userId: string): Promise<RequestWithRelations[]> {
  const { data, error } = await getSupabase()
    .from('saved_requests')
    .select(
      `
      created_at,
      request:purchase_requests (
        *,
        author:profiles!purchase_requests_author_id_fkey (${PROFILE_SUMMARY}),
        category:categories (id, slug, name, emoji, color),
        images:purchase_images (id, storage_path, sort_order)
      )
    `,
    )
    .eq('user_id', userId)
    .order('created_at', { ascending: false });

  if (error) throw error;

  return (data ?? [])
    .map((row) => row.request as unknown as RequestWithRelations | null)
    .filter((r): r is RequestWithRelations => r !== null)
    .map((r) => ({
      ...r,
      isSaved: true,
      images: [...(r.images ?? [])].sort((a, b) => a.sort_order - b.sort_order),
    }));
}

// ---------------------------------------------------------------------
// Reporting
// ---------------------------------------------------------------------

export async function reportContent(params: {
  reporterId: string;
  targetType: ReportTarget;
  targetId: string;
  reasonCode: string;
  details?: string;
}): Promise<void> {
  const { error } = await getSupabase()
    .from('reports')
    .insert({
      reporter_id: params.reporterId,
      target_type: params.targetType,
      target_id: params.targetId,
      reason_code: params.reasonCode,
      details: params.details?.trim() || null,
    });

  // Reporting the same thing twice is not an error worth surfacing.
  if (error && error.code !== '23505') throw error;
}

// ---------------------------------------------------------------------
// Account deletion
// ---------------------------------------------------------------------

/**
 * Permanently deletes the signed-in user's account.
 *
 * This runs the delete_account() RPC, which removes the auth.users row;
 * every table that references it cascades. There is no undo, which is
 * why the UI requires an explicit typed confirmation first.
 */
export async function deleteOwnAccount(): Promise<void> {
  const { error } = await getSupabase().rpc('delete_account');
  if (error) throw error;
}
