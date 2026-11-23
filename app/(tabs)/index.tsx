import React, { useCallback, useMemo, useState } from 'react';
import { FlatList, Pressable, RefreshControl, ScrollView, StyleSheet, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { router } from 'expo-router';
import { useQuery } from '@tanstack/react-query';
import { Bell, Search, Sparkles } from 'lucide-react-native';

import {
  Avatar,
  Chip,
  EmptyState,
  ErrorState,
  IconButton,
  RequestCardSkeleton,
  SegmentedControl,
  Text,
} from '@/components/ui';
import { SORT_OPTIONS, type SortOption } from '@/constants';
import { RequestCard } from '@/features/requests/RequestCard';
import { useCategories, useRequestFeed, useToggleSave } from '@/features/requests/hooks';
import { qk } from '@/lib/query-keys';
import { storageUrl } from '@/lib/supabase';
import { fetchUnreadCount } from '@/services/notifications';
import { useAuthStore, useUserId } from '@/store/auth';
import { useResponsiveLayout, useTheme } from '@/theme';
import type { FeedScope, RequestWithRelations } from '@/types/models';
import { describeError } from '@/utils/errors';

const SCOPES: { value: FeedScope; label: string; emoji: string }[] = [
  { value: 'everyone', label: 'Everyone', emoji: '🌍' },
  { value: 'following', label: 'Following', emoji: '👥' },
  { value: 'mine', label: 'Mine', emoji: '🙋' },
];

function greeting(): string {
  const hour = new Date().getHours();
  if (hour < 12) return 'Good morning';
  if (hour < 18) return 'Good afternoon';
  return 'Good evening';
}

export default function HomeFeedScreen() {
  const theme = useTheme();
  const layout = useResponsiveLayout();
  const insets = useSafeAreaInsets();
  const viewerId = useUserId();
  const profile = useAuthStore((s) => s.profile);

  const [scope, setScope] = useState<FeedScope>('everyone');
  const [sort, setSort] = useState<SortOption>('active');
  const [categoryId, setCategoryId] = useState<string | null>(null);

  const filters = useMemo(() => ({ sort, categoryId, scope }), [sort, categoryId, scope]);

  const feed = useRequestFeed(filters);
  const categories = useCategories();
  const toggleSave = useToggleSave();

  const unread = useQuery({
    queryKey: qk.notifications.unreadCount(viewerId ?? 'none'),
    queryFn: () => fetchUnreadCount(viewerId!),
    enabled: Boolean(viewerId),
    refetchInterval: 60_000,
  });

  const items = useMemo(() => feed.data?.pages.flatMap((page) => page.items) ?? [], [feed.data]);

  const handleToggleSave = useCallback(
    (request: RequestWithRelations) => toggleSave.mutate(request),
    [toggleSave],
  );

  const renderItem = useCallback(
    ({ item }: { item: RequestWithRelations }) => (
      <RequestCard request={item} viewerId={viewerId} onToggleSave={handleToggleSave} />
    ),
    [viewerId, handleToggleSave],
  );

  const displayName = profile?.display_name || profile?.username || 'there';

  const header = (
    <View style={{ gap: theme.spacing.md, paddingBottom: theme.spacing.sm }}>
      <View style={styles.topRow}>
        <Pressable
          accessibilityRole="button"
          accessibilityLabel="Open your profile"
          onPress={() => router.push('/(tabs)/profile')}
          style={styles.greetingRow}
        >
          <Avatar
            uri={storageUrl('avatars', profile?.avatar_url)}
            name={displayName}
            size={44}
            highlighted
          />
          <View style={{ flex: 1 }}>
            <Text variant="caption" tone="tertiary">
              {greeting()} 👋
            </Text>
            <Text variant="headline" numberOfLines={1}>
              {displayName}
            </Text>
          </View>
        </Pressable>

        <IconButton
          icon={Bell}
          accessibilityLabel="Notifications"
          badgeCount={unread.data ?? 0}
          onPress={() => router.push('/notifications')}
        />
      </View>

      <Pressable
        accessibilityRole="search"
        accessibilityLabel="Search purchase requests"
        onPress={() => router.push('/search')}
        style={[
          styles.searchBar,
          {
            backgroundColor: theme.colors.surface,
            borderColor: theme.colors.border,
            borderRadius: 24,
          },
          theme.shadow(1),
        ]}
      >
        <Search size={18} color={theme.colors.textTertiary} />
        <Text variant="body" tone="tertiary">
          Search
        </Text>
      </Pressable>

      <Pressable
        accessibilityRole="button"
        accessibilityLabel="Open the purchase advisor"
        onPress={() => router.push('/advisor')}
        style={[
          styles.advisorCard,
          { backgroundColor: theme.colors.primarySoft, borderRadius: theme.radius.lg },
        ]}
      >
        <Sparkles size={20} color={theme.colors.primary} />
        <View style={{ flex: 1 }}>
          <Text variant="bodyStrong">🤖 Not sure yet?</Text>
          <Text variant="subhead" tone="secondary">
            Answer five questions and get a straight recommendation.
          </Text>
        </View>
      </Pressable>

      <SegmentedControl
        options={SCOPES}
        value={scope}
        onChange={setScope}
        accessibilityLabel="Choose whose requests to see"
      />

      <View style={{ gap: theme.spacing.sm }}>
        <Text variant="headline">🗂️ Categories</Text>
        <ScrollView
          horizontal
          showsHorizontalScrollIndicator={false}
          contentContainerStyle={{ gap: 8, paddingRight: 16 }}
        >
          <Chip
            label="All"
            emoji="✨"
            selected={categoryId === null}
            onPress={() => setCategoryId(null)}
          />
          {(categories.data ?? []).map((category) => (
            <Chip
              key={category.id}
              label={category.name}
              emoji={category.emoji}
              selected={categoryId === category.id}
              onPress={() => setCategoryId(category.id)}
            />
          ))}
        </ScrollView>
      </View>

      <View style={{ gap: theme.spacing.sm }}>
        <Text variant="headline">⚡ Feed Filter</Text>
        <SegmentedControl
          options={SORT_OPTIONS}
          value={sort}
          onChange={setSort}
          variant="pills"
          scrollable
          accessibilityLabel="Sort and filter the feed"
        />
      </View>
    </View>
  );

  const renderEmpty = () => {
    if (feed.isLoading) {
      return (
        <View style={{ gap: theme.spacing.md }}>
          <RequestCardSkeleton />
          <RequestCardSkeleton />
          <RequestCardSkeleton />
        </View>
      );
    }

    if (feed.isError) {
      return (
        <ErrorState
          message={describeError(feed.error, 'We could not load the feed.')}
          onRetry={() => void feed.refetch()}
        />
      );
    }

    if (scope === 'following') {
      return (
        <EmptyState
          emoji="👥"
          title="Your following feed is quiet"
          message="Follow a few people and their purchase questions will show up here."
          actionLabel="Find people to follow"
          onAction={() => router.push('/search')}
        />
      );
    }

    if (scope === 'mine') {
      return (
        <EmptyState
          emoji="🙋"
          title="You have not asked anything yet"
          message="Post the thing you are hesitating over and let the community weigh in."
          actionLabel="Ask the community"
          onAction={() => router.push('/(tabs)/create')}
        />
      );
    }

    return (
      <EmptyState
        emoji="🌱"
        title="Nothing here yet"
        message="Be the first to ask. Post something you are thinking about buying."
        actionLabel="Ask the community"
        onAction={() => router.push('/(tabs)/create')}
      />
    );
  };

  return (
    <View style={{ flex: 1, backgroundColor: theme.colors.background }}>
      <FlatList
        data={items}
        keyExtractor={(item) => item.id}
        renderItem={renderItem}
        ListHeaderComponent={header}
        ListEmptyComponent={renderEmpty}
        contentContainerStyle={{
          ...layout.contentStyle,
          paddingHorizontal: layout.gutter,
          paddingTop: insets.top + theme.spacing.sm,
          paddingBottom: 96 + insets.bottom,
          gap: theme.spacing.md,
        }}
        showsVerticalScrollIndicator={false}
        onEndReachedThreshold={0.6}
        onEndReached={() => {
          if (feed.hasNextPage && !feed.isFetchingNextPage) void feed.fetchNextPage();
        }}
        ListFooterComponent={feed.isFetchingNextPage ? <RequestCardSkeleton /> : undefined}
        refreshControl={
          <RefreshControl
            refreshing={feed.isRefetching && !feed.isFetchingNextPage}
            onRefresh={() => void feed.refetch()}
            tintColor={theme.colors.primary}
            colors={[theme.colors.primary]}
          />
        }
      />
    </View>
  );
}

const styles = StyleSheet.create({
  topRow: { flexDirection: 'row', alignItems: 'center', gap: 12 },
  greetingRow: { flexDirection: 'row', alignItems: 'center', gap: 12, flex: 1 },
  searchBar: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
    height: 48,
    paddingHorizontal: 14,
    borderWidth: 1,
  },
  advisorCard: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 12,
    padding: 14,
  },
});
