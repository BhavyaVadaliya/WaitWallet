import { appConfig } from '@/constants/config';
import { getSupabase } from '@/lib/supabase';
import type { CommentRow } from '@/types/database';
import type { CommentWithAuthor, Page } from '@/types/models';

const COMMENT_SELECT = `
  *,
  author:profiles!comments_author_id_fkey (id, username, display_name, avatar_url)
` as const;

const PAGE_SIZE = appConfig.limits.commentsPageSize;

/**
 * Comments for one request, as threads.
 *
 * Replies are fetched alongside their roots and nested in memory. The
 * schema enforces a single level of nesting (a reply to a reply is
 * re-pointed at the thread root by a trigger), so one extra query is
 * always enough - no recursion, no N+1.
 */
export async function fetchComments(
  requestId: string,
  page: number,
  viewerId: string | null,
): Promise<Page<CommentWithAuthor>> {
  const supabase = getSupabase();
  const from = page * PAGE_SIZE;

  const { data: roots, error } = await supabase
    .from('comments')
    .select(COMMENT_SELECT)
    .eq('request_id', requestId)
    .is('parent_id', null)
    .order('created_at', { ascending: false })
    .range(from, from + PAGE_SIZE - 1);

  if (error) throw error;

  const rootComments = (roots as CommentWithAuthor[] | null) ?? [];
  if (rootComments.length === 0) return { items: [], nextPage: null };

  const rootIds = rootComments.map((c) => c.id);

  const [repliesResult, likesResult] = await Promise.all([
    supabase
      .from('comments')
      .select(COMMENT_SELECT)
      .in('parent_id', rootIds)
      .order('created_at', { ascending: true }),
    viewerId
      ? supabase.from('comment_likes').select('comment_id').eq('user_id', viewerId)
      : Promise.resolve({ data: [] as { comment_id: string }[] }),
  ]);

  const replies = (repliesResult.data as CommentWithAuthor[] | null) ?? [];
  const likedIds = new Set((likesResult.data ?? []).map((row) => row.comment_id));

  const withLike = (comment: CommentWithAuthor): CommentWithAuthor => ({
    ...comment,
    likedByMe: likedIds.has(comment.id),
  });

  const items = rootComments.map((root) => ({
    ...withLike(root),
    replies: replies.filter((reply) => reply.parent_id === root.id).map(withLike),
  }));

  return {
    items,
    nextPage: rootComments.length === PAGE_SIZE ? page + 1 : null,
  };
}

export async function addComment(
  requestId: string,
  authorId: string,
  body: string,
  parentId?: string | null,
): Promise<CommentRow> {
  const { data, error } = await getSupabase()
    .from('comments')
    .insert({
      request_id: requestId,
      author_id: authorId,
      body: body.trim(),
      parent_id: parentId ?? null,
    })
    .select('*')
    .single();

  if (error) throw error;
  return data;
}

export async function updateComment(id: string, body: string): Promise<CommentRow> {
  const { data, error } = await getSupabase()
    .from('comments')
    .update({ body: body.trim() })
    .eq('id', id)
    .select('*')
    .single();

  if (error) throw error;
  return data;
}

/**
 * RLS refuses a delete by matching no rows rather than by raising, so
 * the deleted id is asked for and an empty result treated as refusal.
 * Without it, deleting someone else's comment reports success. See the
 * note in docs/ARCHITECTURE.md.
 */
export async function deleteComment(id: string): Promise<void> {
  const { data, error } = await getSupabase().from('comments').delete().eq('id', id).select('id');

  if (error) throw error;
  if (!data || data.length === 0) {
    throw new Error('That comment could not be deleted. It may already be gone, or not yours.');
  }
}

/**
 * Likes are a plain insert/delete on a composite-key table, so a double
 * tap can never create two likes - the primary key rejects it.
 */
export async function toggleCommentLike(
  commentId: string,
  userId: string,
  currentlyLiked: boolean,
): Promise<boolean> {
  const supabase = getSupabase();

  if (currentlyLiked) {
    const { error } = await supabase
      .from('comment_likes')
      .delete()
      .eq('comment_id', commentId)
      .eq('user_id', userId);
    if (error) throw error;
    return false;
  }

  const { error } = await supabase
    .from('comment_likes')
    .insert({ comment_id: commentId, user_id: userId });

  // A duplicate means it was already liked; treat that as success.
  if (error && error.code !== '23505') throw error;
  return true;
}
