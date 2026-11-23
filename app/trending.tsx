import React, { useMemo, useState } from 'react';
import { FlatList, RefreshControl, View } from 'react-native';
import { useLocalSearchParams } from 'expo-router';

import {
  EmptyState,
  ErrorState,
  RequestCardSkeleton,
  Screen,
  ScreenHeader,
  SegmentedControl,
  Text,
} from '@/components/ui';
import { SORT_OPTIONS, type SortOption } from '@/constants';
import { RequestCard } from '@/features/requests/RequestCard';
import { useCategories, useRequestFeed, useToggleSave } from '@/features/requests/hooks';
import { useUserId } from '@/store/auth';
import { useTheme } from '@/theme';
import { describeError } from '@/utils/errors';

export default function TrendingScreen() {
  const theme = useTheme();
  const viewerId = useUserId();
  const params = useLocalSearchParams<{ categoryId?: string }>();
  const categoryId = typeof params.categoryId === 'string' ? params.categoryId : null;

  const [sort, setSort] = useState<SortOption>('trending');

  const categories = useCategories();
  const category = categories.data?.find((c) => c.id === categoryId) ?? null;

  const feed = useRequestFeed(
    useMemo(() => ({ sort, categoryId, scope: 'everyone' as const }), [sort, categoryId]),
  );
  const toggleSave = useToggleSave();

  const items = useMemo(() => feed.data?.pages.flatMap((p) => p.items) ?? [], [feed.data]);

  return (
    <Screen padded={false}>
      <ScreenHeader
        title={category ? category.name : 'Trending'}
        emoji={category ? category.emoji : '🔥'}
        subtitle={category ? 'Browsing one category' : 'The decisions getting the most attention'}
      />

      <FlatList
        data={items}
        keyExtractor={(item) => item.id}
        ListHeaderComponent={
          <View style={{ paddingBottom: theme.spacing.sm }}>
            <SegmentedControl
              options={SORT_OPTIONS}
              value={sort}
              onChange={setSort}
              variant="pills"
              scrollable
              accessibilityLabel="Sort and filter trending requests"
            />
          </View>
        }
        contentContainerStyle={{
          paddingHorizontal: theme.spacing.md,
          paddingBottom: theme.spacing.xxl,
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
        ListEmptyComponent={
          feed.isLoading ? (
            <View style={{ gap: theme.spacing.md }}>
              <RequestCardSkeleton />
              <RequestCardSkeleton />
            </View>
          ) : feed.isError ? (
            <ErrorState
              message={describeError(feed.error, 'We could not load this.')}
              onRetry={() => void feed.refetch()}
            />
          ) : (
            <EmptyState
              emoji="🌱"
              title="Nothing here yet"
              message={
                category
                  ? `Nobody has asked about ${category.name.toLowerCase()} yet. You could be first.`
                  : 'No requests are trending right now. Check back later.'
              }
              compact
            />
          )
        }
        renderItem={({ item, index }) => (
          <View style={{ gap: 8 }}>
            <View
              style={{ flexDirection: 'row', alignItems: 'center', gap: 8, paddingHorizontal: 4 }}
            >
              <View
                style={{
                  width: 28,
                  height: 28,
                  borderRadius: 14,
                  backgroundColor:
                    index === 0
                      ? '#6366F1'
                      : index === 1
                        ? '#4F46E5'
                        : index === 2
                          ? '#818CF8'
                          : theme.colors.surfaceMuted,
                  alignItems: 'center',
                  justifyContent: 'center',
                }}
              >
                <Text
                  variant="caption"
                  color={index < 3 ? '#FFFFFF' : theme.colors.textSecondary}
                  style={{ fontWeight: '800' }}
                >
                  {index + 1}
                </Text>
              </View>
              <Text variant="subhead" tone="secondary" style={{ fontWeight: '700' }}>
                Trending #{index + 1}
              </Text>
            </View>
            <RequestCard
              request={item}
              viewerId={viewerId}
              onToggleSave={(request) => toggleSave.mutate(request)}
            />
          </View>
        )}
      />
    </Screen>
  );
}
