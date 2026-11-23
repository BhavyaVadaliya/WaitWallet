import React, { useCallback, useMemo, useState } from 'react';
import {
  Alert,
  FlatList,
  KeyboardAvoidingView,
  Platform,
  Pressable,
  StyleSheet,
  View,
} from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { router, useLocalSearchParams } from 'expo-router';
import { useInfiniteQuery, useMutation, useQueryClient } from '@tanstack/react-query';
import { Heart, Lightbulb, Send, X } from 'lucide-react-native';

import {
  Avatar,
  Card,
  EmptyState,
  ErrorState,
  IconButton,
  Input,
  Screen,
  ScreenHeader,
  Skeleton,
  Text,
} from '@/components/ui';
import { qk } from '@/lib/query-keys';
import { storageUrl } from '@/lib/supabase';
import { addComment, deleteComment, fetchComments, toggleCommentLike } from '@/services/comments';
import { useUserId } from '@/store/auth';
import { useTheme } from '@/theme';
import type { CommentWithAuthor } from '@/types/models';
import { describeError } from '@/utils/errors';
import { formatCount, timeAgo } from '@/utils/format';
import { haptics } from '@/utils/haptics';

export default function CommentsScreen() {
  const theme = useTheme();
  const insets = useSafeAreaInsets();
  const params = useLocalSearchParams<{ id?: string }>();
  const requestId = typeof params.id === 'string' ? params.id : undefined;

  const viewerId = useUserId();
  const queryClient = useQueryClient();

  const [body, setBody] = useState('');
  const [replyTo, setReplyTo] = useState<CommentWithAuthor | null>(null);

  const comments = useInfiniteQuery({
    queryKey: qk.comments.forRequest(requestId ?? 'none'),
    initialPageParam: 0,
    queryFn: ({ pageParam }) => fetchComments(requestId!, pageParam as number, viewerId),
    getNextPageParam: (last) => last.nextPage,
    enabled: Boolean(requestId),
  });

  const items = useMemo(
    () => comments.data?.pages.flatMap((page) => page.items) ?? [],
    [comments.data],
  );

  const post = useMutation({
    mutationFn: () => addComment(requestId!, viewerId!, body, replyTo?.id ?? null),
    onSuccess: () => {
      haptics.success();
      setBody('');
      setReplyTo(null);
      void comments.refetch();
      void queryClient.invalidateQueries({ queryKey: qk.requests.detail(requestId!) });
    },
    onError: (error) => {
      haptics.error();
      Alert.alert('That did not post', describeError(error));
    },
  });

  const like = useMutation({
    mutationFn: (comment: CommentWithAuthor) =>
      toggleCommentLike(comment.id, viewerId!, Boolean(comment.likedByMe)),
    onSuccess: () => void comments.refetch(),
  });

  const remove = useMutation({
    mutationFn: (commentId: string) => deleteComment(commentId),
    onSuccess: () => {
      void comments.refetch();
      void queryClient.invalidateQueries({ queryKey: qk.requests.detail(requestId!) });
    },
    onError: (error) => Alert.alert('That did not work', describeError(error)),
  });

  const confirmDelete = useCallback(
    (comment: CommentWithAuthor) => {
      Alert.alert('Delete this comment?', 'This cannot be undone.', [
        { text: 'Keep it', style: 'cancel' },
        { text: 'Delete', style: 'destructive', onPress: () => remove.mutate(comment.id) },
      ]);
    },
    [remove],
  );

  const canSend = body.trim().length > 0 && !post.isPending && Boolean(viewerId);

  const renderComment = ({ item }: { item: CommentWithAuthor }) => (
    <View style={{ gap: theme.spacing.sm }}>
      <CommentRow
        comment={item}
        viewerId={viewerId}
        onReply={() => setReplyTo(item)}
        onLike={() => like.mutate(item)}
        onDelete={() => confirmDelete(item)}
      />
      {item.replies?.map((reply) => (
        <View key={reply.id} style={{ paddingLeft: theme.spacing.xl }}>
          <CommentRow
            comment={reply}
            viewerId={viewerId}
            // Replies are flattened to one level, so replying to a
            // reply threads under the same root.
            onReply={() => setReplyTo(item)}
            onLike={() => like.mutate(reply)}
            onDelete={() => confirmDelete(reply)}
          />
        </View>
      ))}
    </View>
  );

  const renderEmpty = () => {
    if (comments.isLoading) {
      return (
        <View style={{ gap: theme.spacing.md }}>
          {[0, 1, 2].map((key) => (
            <View key={key} style={{ flexDirection: 'row', gap: 10 }}>
              <Skeleton width={34} height={34} radius={17} />
              <View style={{ flex: 1, gap: 6 }}>
                <Skeleton width="40%" height={11} />
                <Skeleton height={12} />
                <Skeleton width="70%" height={12} />
              </View>
            </View>
          ))}
        </View>
      );
    }

    if (comments.isError) {
      return (
        <ErrorState
          message={describeError(comments.error, 'We could not load the comments.')}
          onRetry={() => void comments.refetch()}
        />
      );
    }

    return (
      <EmptyState
        emoji="💬"
        title="No comments yet"
        message="Be the first to say something useful. A reason beats a reaction."
        compact
      />
    );
  };

  return (
    <Screen padded={false}>
      <ScreenHeader
        title="Comments"
        emoji="💬"
        onBack={() => (router.canGoBack() ? router.back() : router.replace('/(tabs)'))}
      />

      <KeyboardAvoidingView
        style={{ flex: 1 }}
        behavior={Platform.OS === 'ios' ? 'padding' : undefined}
        keyboardVerticalOffset={Platform.OS === 'ios' ? 8 : 0}
      >
        <FlatList
          data={items}
          keyExtractor={(item) => item.id}
          renderItem={renderComment}
          ListHeaderComponent={
            <Pressable
              accessibilityRole="button"
              accessibilityLabel="Suggest cheaper alternative"
              onPress={() => requestId && router.push(`/requests/${requestId}`)}
            >
              <Card
                elevation={0}
                style={{
                  backgroundColor: theme.colors.primarySoft,
                  borderColor: theme.colors.primaryBorder,
                  flexDirection: 'row',
                  alignItems: 'center',
                  gap: 12,
                  marginBottom: theme.spacing.xs,
                }}
              >
                <Lightbulb size={24} color={theme.colors.primary} />
                <View style={{ flex: 1, gap: 2 }}>
                  <Text variant="bodyStrong">Suggest Cheaper Alternative 💡</Text>
                  <Text variant="caption" tone="secondary">
                    Found a better deal or refurbished pick? Help them save.
                  </Text>
                </View>
              </Card>
            </Pressable>
          }
          ListEmptyComponent={renderEmpty}
          contentContainerStyle={{
            paddingHorizontal: theme.spacing.md,
            paddingBottom: theme.spacing.lg,
            gap: theme.spacing.md,
          }}
          keyboardShouldPersistTaps="handled"
          showsVerticalScrollIndicator={false}
          onEndReachedThreshold={0.5}
          onEndReached={() => {
            if (comments.hasNextPage && !comments.isFetchingNextPage) {
              void comments.fetchNextPage();
            }
          }}
        />

        {/* ---- Composer ---- */}
        <View
          style={[
            styles.composer,
            {
              backgroundColor: theme.colors.surface,
              borderTopColor: theme.colors.border,
              paddingBottom: insets.bottom + 10,
            },
          ]}
        >
          {replyTo ? (
            <View style={styles.replyBanner}>
              <Text variant="caption" tone="secondary" style={{ flex: 1 }} numberOfLines={1}>
                Replying to {replyTo.author?.display_name || replyTo.author?.username || 'someone'}
              </Text>
              <Pressable
                accessibilityRole="button"
                accessibilityLabel="Cancel reply"
                hitSlop={theme.hitSlop}
                onPress={() => setReplyTo(null)}
              >
                <X size={16} color={theme.colors.textTertiary} />
              </Pressable>
            </View>
          ) : null}

          <View style={styles.composerRow}>
            <CommentInput value={body} onChange={setBody} />
            <IconButton
              icon={Send}
              accessibilityLabel="Post comment"
              variant={canSend ? 'filled' : 'soft'}
              color={canSend ? '#FFFFFF' : theme.colors.textTertiary}
              disabled={!canSend}
              onPress={() => post.mutate()}
            />
          </View>
        </View>
      </KeyboardAvoidingView>
    </Screen>
  );
}

/** Split out so typing does not re-render the whole comment list. */
function CommentInput({ value, onChange }: { value: string; onChange: (next: string) => void }) {
  return (
    <View style={{ flex: 1 }}>
      <Input
        placeholder="Add a comment…"
        value={value}
        onChangeText={onChange}
        maxLength={2000}
        multiline
        containerStyle={{ flex: 1 }}
      />
      {value.length > 1800 ? (
        <Text variant="caption" tone="tertiary" align="right">
          {value.length} / 2000
        </Text>
      ) : null}
    </View>
  );
}

function CommentRow({
  comment,
  viewerId,
  onReply,
  onLike,
  onDelete,
}: {
  comment: CommentWithAuthor;
  viewerId: string | null;
  onReply: () => void;
  onLike: () => void;
  onDelete: () => void;
}) {
  const theme = useTheme();
  const isMine = viewerId !== null && comment.author_id === viewerId;
  const name = comment.author?.display_name || comment.author?.username || 'Someone';

  return (
    <View style={styles.commentRow}>
      <Pressable
        accessibilityRole="button"
        accessibilityLabel={`View ${name}'s profile`}
        onPress={() => comment.author && router.push(`/users/${comment.author.id}`)}
      >
        <Avatar uri={storageUrl('avatars', comment.author?.avatar_url)} name={name} size={34} />
      </Pressable>

      <View style={{ flex: 1, gap: 4 }}>
        <View style={styles.commentHeader}>
          <Text variant="subhead" numberOfLines={1} style={{ flex: 1 }}>
            {name}
            {isMine ? ' (you)' : ''}
          </Text>
          <Text variant="caption" tone="tertiary">
            {timeAgo(comment.created_at)}
            {comment.edited_at ? ' · edited' : ''}
          </Text>
        </View>

        <Text variant="callout">{comment.body}</Text>

        <View style={styles.commentActions}>
          <Pressable
            accessibilityRole="button"
            accessibilityLabel={comment.likedByMe ? 'Unlike this comment' : 'Like this comment'}
            hitSlop={theme.hitSlop}
            onPress={() => {
              haptics.tap();
              onLike();
            }}
            style={styles.actionButton}
          >
            <Heart
              size={14}
              color={comment.likedByMe ? theme.colors.danger : theme.colors.textTertiary}
              fill={comment.likedByMe ? theme.colors.danger : 'transparent'}
            />
            {comment.likes_count > 0 ? (
              <Text variant="caption" tone="tertiary">
                {formatCount(comment.likes_count)}
              </Text>
            ) : null}
          </Pressable>

          <Pressable
            accessibilityRole="button"
            accessibilityLabel="Reply to this comment"
            hitSlop={theme.hitSlop}
            onPress={onReply}
          >
            <Text variant="caption" tone="secondary">
              Reply
            </Text>
          </Pressable>

          {isMine ? (
            <Pressable
              accessibilityRole="button"
              accessibilityLabel="Delete this comment"
              hitSlop={theme.hitSlop}
              onPress={onDelete}
            >
              <Text variant="caption" color={theme.colors.danger}>
                Delete
              </Text>
            </Pressable>
          ) : (
            <Pressable
              accessibilityRole="button"
              accessibilityLabel="Report this comment"
              hitSlop={theme.hitSlop}
              onPress={() =>
                router.push({
                  pathname: '/report',
                  params: { targetType: 'comment', targetId: comment.id },
                })
              }
            >
              <Text variant="caption" tone="tertiary">
                Report
              </Text>
            </Pressable>
          )}
        </View>
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  commentRow: { flexDirection: 'row', gap: 10 },
  commentHeader: { flexDirection: 'row', alignItems: 'center', gap: 8 },
  commentActions: { flexDirection: 'row', alignItems: 'center', gap: 16, marginTop: 2 },
  actionButton: { flexDirection: 'row', alignItems: 'center', gap: 4 },
  composer: {
    borderTopWidth: StyleSheet.hairlineWidth,
    paddingHorizontal: 16,
    paddingTop: 10,
    gap: 8,
  },
  composerRow: { flexDirection: 'row', alignItems: 'flex-end', gap: 8 },
  replyBanner: { flexDirection: 'row', alignItems: 'center', gap: 8 },
});
