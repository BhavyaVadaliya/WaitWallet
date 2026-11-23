import React, { useCallback, useMemo, useState } from 'react';
import { FlatList, Pressable, RefreshControl, StyleSheet, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { router } from 'expo-router';
import { Search, TrendingUp } from 'lucide-react-native';

import {
  Card,
  EmptyState,
  ErrorState,
  RequestCardSkeleton,
  SegmentedControl,
  Text,
} from '@/components/ui';
import { SORT_OPTIONS, type SortOption } from '@/constants';
import { RequestCard } from '@/features/requests/RequestCard';
import { useCategories, useRequestFeed, useToggleSave } from '@/features/requests/hooks';
import { useUserId } from '@/store/auth';
import { useResponsiveLayout, useTheme } from '@/theme';
import type { RequestWithRelations } from '@/types/models';
import { describeError } from '@/utils/errors';

export default function ExploreScreen() {
  const theme = useTheme();
  const layout = useResponsiveLayout();
  const insets = useSafeAreaInsets();
  const viewerId = useUserId();

  const [sort, setSort] = useState<SortOption>('active');
  const [categoryId, setCategoryId] = useState<string | null>(null);

  const categories = useCategories();
  const feed = useRequestFeed(
    useMemo(() => ({ sort, categoryId, scope: 'everyone' as const }), [sort, categoryId]),
  );
  const toggleSave = useToggleSave();

  const items = useMemo(() => feed.data?.pages.flatMap((p) => p.items) ?? [], [feed.data]);

  const handleToggleSave = useCallback(
    (request: RequestWithRelations) => toggleSave.mutate(request),
    [toggleSave],
  );

  const selectedCategory = categories.data?.find((c) => c.id === categoryId) ?? null;

  const header = (
    <View style={{ gap: theme.spacing.md, paddingBottom: theme.spacing.sm }}>
      <View style={styles.titleRow}>
        <View style={{ flex: 1 }}>
          <Text variant="title1">Explore 🔎</Text>
          <Text variant="subhead" tone="secondary">
            See what the community is deciding on
          </Text>
        </View>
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
        accessibilityLabel="See trending requests"
        onPress={() => router.push('/trending')}
      >
        <Card style={{ flexDirection: 'row', alignItems: 'center', gap: 12 }}>
          <View style={[styles.trendingIcon, { backgroundColor: theme.colors.warningSoft }]}>
            <TrendingUp size={20} color={theme.colors.warning} />
          </View>
          <View style={{ flex: 1 }}>
            <Text variant="bodyStrong">🔥 Trending right now</Text>
            <Text variant="subhead" tone="secondary">
              The decisions getting the most votes today
            </Text>
          </View>
          <Text variant="headline" tone="tertiary">
            ›
          </Text>
        </Card>
      </Pressable>

      <View style={{ gap: theme.spacing.sm }}>
        <View style={styles.sectionHeader}>
          <Text variant="headline">🗂️ Browse by category</Text>
          <Pressable
            accessibilityRole="button"
            accessibilityLabel="See all categories"
            onPress={() => router.push('/categories')}
          >
            <Text variant="subhead" color={theme.colors.primary}>
              See all
            </Text>
          </Pressable>
        </View>

        <View style={styles.categoryGrid}>
          {(categories.data ?? []).slice(0, 8).map((category) => {
            const selected = categoryId === category.id;
            return (
              <Pressable
                key={category.id}
                accessibilityRole="button"
                accessibilityState={{ selected }}
                accessibilityLabel={`Filter by ${category.name}`}
                onPress={() => setCategoryId(selected ? null : category.id)}
                style={[
                  styles.categoryTile,
                  {
                    backgroundColor: selected ? theme.colors.primarySoft : theme.colors.surface,
                    borderColor: selected ? theme.colors.primaryBorder : theme.colors.border,
                    borderRadius: theme.radius.lg,
                  },
                ]}
              >
                <Text style={{ fontSize: 24 }}>{category.emoji}</Text>
                <Text variant="caption" numberOfLines={1} align="center">
                  {category.name}
                </Text>
              </Pressable>
            );
          })}
        </View>
      </View>

      <View style={{ gap: theme.spacing.sm }}>
        <Text variant="headline">⚡ Feed Filter</Text>
        <SegmentedControl
          options={SORT_OPTIONS}
          value={sort}
          onChange={setSort}
          variant="pills"
          scrollable
          accessibilityLabel="Sort and filter the explore feed"
        />
      </View>

      {selectedCategory ? (
        <Text variant="subhead" tone="secondary">
          Showing {selectedCategory.emoji} {selectedCategory.name}
        </Text>
      ) : null}
    </View>
  );

  const renderEmpty = () => {
    if (feed.isLoading) {
      return (
        <View style={{ gap: theme.spacing.md }}>
          <RequestCardSkeleton />
          <RequestCardSkeleton />
        </View>
      );
    }
    if (feed.isError) {
      return (
        <ErrorState
          message={describeError(feed.error, 'We could not load this.')}
          onRetry={() => void feed.refetch()}
        />
      );
    }
    return (
      <EmptyState
        emoji="🔍"
        title="Nothing in this category yet"
        message="Try another category, or be the first to ask about one."
        actionLabel="Clear the filter"
        onAction={() => setCategoryId(null)}
        compact
      />
    );
  };

  return (
    <View style={{ flex: 1, backgroundColor: theme.colors.background }}>
      <FlatList
        data={items}
        keyExtractor={(item) => item.id}
        renderItem={({ item }) => (
          <RequestCard request={item} viewerId={viewerId} onToggleSave={handleToggleSave} />
        )}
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
  titleRow: { flexDirection: 'row', alignItems: 'center' },
  searchBar: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
    height: 48,
    paddingHorizontal: 14,
    borderWidth: 1,
  },
  trendingIcon: {
    width: 44,
    height: 44,
    borderRadius: 14,
    alignItems: 'center',
    justifyContent: 'center',
  },
  sectionHeader: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
  },
  categoryGrid: { flexDirection: 'row', flexWrap: 'wrap', gap: 8 },
  categoryTile: {
    width: '23%',
    minWidth: 76,
    // A fixed height rather than aspectRatio: 1. Square tiles are fine
    // at phone width but become 135pt boxes holding one small emoji
    // once the content area widens on a tablet.
    height: 86,
    alignItems: 'center',
    justifyContent: 'center',
    gap: 6,
    borderWidth: 1,
    paddingHorizontal: 4,
  },
});
