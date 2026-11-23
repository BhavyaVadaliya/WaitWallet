import React, { useMemo } from 'react';
import { FlatList, Pressable, StyleSheet, View } from 'react-native';
import { router } from 'expo-router';
import { useInfiniteQuery, useMutation, useQueryClient } from '@tanstack/react-query';
import { Settings2 } from 'lucide-react-native';

import {
  Avatar,
  EmptyState,
  ErrorState,
  IconButton,
  Screen,
  ScreenHeader,
  Skeleton,
  Text,
} from '@/components/ui';
import { qk } from '@/lib/query-keys';
import { storageUrl } from '@/lib/supabase';
import {
  fetchNotifications,
  markAllNotificationsRead,
  markNotificationRead,
} from '@/services/notifications';
import { useUserId } from '@/store/auth';
import { useTheme } from '@/theme';
import type { NotificationType } from '@/types/database';
import type { NotificationWithActor } from '@/types/models';
import { describeError } from '@/utils/errors';
import { timeAgo } from '@/utils/format';

const TYPE_EMOJI: Record<NotificationType, string> = {
  vote: '🗳️',
  comment: '💬',
  reply: '↩️',
  comment_like: '❤️',
  follow: '👥',
  group_invite: '✉️',
  group_update: '🔔',
  voting_closed: '⏰',
  achievement: '🏆',
  system: '📣',
};

export default function NotificationsScreen() {
  const theme = useTheme();
  const userId = useUserId();
  const queryClient = useQueryClient();

  const notifications = useInfiniteQuery({
    queryKey: qk.notifications.list(userId ?? 'none'),
    initialPageParam: 0,
    queryFn: ({ pageParam }) => fetchNotifications(userId!, pageParam as number),
    getNextPageParam: (last) => last.nextPage,
    enabled: Boolean(userId),
  });

  const items = useMemo(
    () => notifications.data?.pages.flatMap((page) => page.items) ?? [],
    [notifications.data],
  );

  const unreadCount = items.filter((item) => item.read_at === null).length;

  const markAll = useMutation({
    mutationFn: () => markAllNotificationsRead(userId!),
    onSuccess: () => {
      void notifications.refetch();
      void queryClient.invalidateQueries({ queryKey: qk.notifications.unreadCount(userId!) });
    },
  });

  const open = async (item: NotificationWithActor) => {
    if (item.read_at === null) {
      await markNotificationRead(item.id).catch(() => {});
      void notifications.refetch();
      void queryClient.invalidateQueries({ queryKey: qk.notifications.unreadCount(userId!) });
    }

    // Deep-link from the payload the trigger wrote.
    if (item.request_id) {
      if (item.type === 'comment' || item.type === 'reply' || item.type === 'comment_like') {
        router.push(`/requests/${item.request_id}/comments`);
      } else {
        router.push(`/requests/${item.request_id}`);
      }
      return;
    }
    if (item.group_id) {
      router.push(`/groups/${item.group_id}`);
      return;
    }
    if (item.type === 'follow' && item.actor_id) {
      router.push(`/users/${item.actor_id}`);
      return;
    }
    if (item.type === 'achievement') {
      router.push('/profile/achievements');
    }
  };

  return (
    <Screen padded={false}>
      <ScreenHeader
        title="Notifications"
        emoji="🔔"
        subtitle={unreadCount > 0 ? `${unreadCount} unread` : 'You are all caught up'}
        right={
          <IconButton
            icon={Settings2}
            accessibilityLabel="Notification settings"
            onPress={() => router.push('/settings/notifications')}
          />
        }
      />

      <FlatList
        data={items}
        keyExtractor={(item) => item.id}
        contentContainerStyle={{
          paddingHorizontal: theme.spacing.md,
          paddingBottom: theme.spacing.xxl,
          gap: theme.spacing.sm,
        }}
        ListHeaderComponent={
          unreadCount > 0 ? (
            <Pressable
              accessibilityRole="button"
              accessibilityLabel="Mark all notifications as read"
              onPress={() => markAll.mutate()}
              style={{ alignSelf: 'flex-end', paddingVertical: 6 }}
            >
              <Text variant="subhead" color={theme.colors.primary}>
                Mark all as read
              </Text>
            </Pressable>
          ) : undefined
        }
        ListEmptyComponent={
          notifications.isLoading ? (
            <View style={{ gap: theme.spacing.sm }}>
              {[0, 1, 2, 3].map((key) => (
                <Skeleton key={key} height={66} radius={theme.radius.lg} />
              ))}
            </View>
          ) : notifications.isError ? (
            <ErrorState
              message={describeError(notifications.error, 'We could not load your notifications.')}
              onRetry={() => void notifications.refetch()}
            />
          ) : (
            <EmptyState
              emoji="🔔"
              title="Nothing yet"
              message="Votes, comments and group invitations will show up here."
            />
          )
        }
        onEndReachedThreshold={0.6}
        onEndReached={() => {
          if (notifications.hasNextPage && !notifications.isFetchingNextPage) {
            void notifications.fetchNextPage();
          }
        }}
        renderItem={({ item }) => {
          const unread = item.read_at === null;
          const actorName = item.actor?.display_name || item.actor?.username || null;

          return (
            <Pressable
              accessibilityRole="button"
              accessibilityLabel={`${item.title}. ${unread ? 'Unread.' : ''}`}
              onPress={() => void open(item)}
              style={({ pressed }) => [
                styles.row,
                {
                  backgroundColor: unread
                    ? theme.colors.primarySoft
                    : pressed
                      ? theme.colors.surfaceMuted
                      : theme.colors.surface,
                  borderColor: unread ? theme.colors.primaryBorder : theme.colors.border,
                  borderRadius: theme.radius.lg,
                },
              ]}
            >
              {item.actor ? (
                <Avatar
                  uri={storageUrl('avatars', item.actor.avatar_url)}
                  name={actorName}
                  size={40}
                />
              ) : (
                <View
                  style={[
                    styles.emojiTile,
                    { backgroundColor: theme.colors.surfaceMuted, borderRadius: 20 },
                  ]}
                >
                  <Text style={{ fontSize: 18 }}>{TYPE_EMOJI[item.type]}</Text>
                </View>
              )}

              <View style={{ flex: 1, gap: 2 }}>
                <Text variant="bodyStrong" numberOfLines={1}>
                  {TYPE_EMOJI[item.type]} {item.title}
                </Text>
                {item.body ? (
                  <Text variant="subhead" tone="secondary" numberOfLines={2}>
                    {item.body}
                  </Text>
                ) : null}
                <Text variant="caption" tone="tertiary">
                  {timeAgo(item.created_at)}
                </Text>
              </View>

              {unread ? (
                <View style={[styles.dot, { backgroundColor: theme.colors.primary }]} />
              ) : null}
            </Pressable>
          );
        }}
      />
    </Screen>
  );
}

const styles = StyleSheet.create({
  row: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 12,
    padding: 12,
    borderWidth: 1,
  },
  emojiTile: { width: 40, height: 40, alignItems: 'center', justifyContent: 'center' },
  dot: { width: 8, height: 8, borderRadius: 4 },
});
