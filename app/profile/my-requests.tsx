import React, { useMemo, useState } from 'react';
import { FlatList, View } from 'react-native';
import { router } from 'expo-router';

import {
  EmptyState,
  ErrorState,
  RequestCardSkeleton,
  Screen,
  ScreenHeader,
  SegmentedControl,
} from '@/components/ui';
import { RequestCard } from '@/features/requests/RequestCard';
import { useRequestFeed, useToggleSave } from '@/features/requests/hooks';
import { useUserId } from '@/store/auth';
import { useTheme } from '@/theme';
import { describeError } from '@/utils/errors';

type Filter = 'all' | 'open' | 'decided';

export default function MyRequestsScreen() {
  const theme = useTheme();
  const userId = useUserId();
  const [filter, setFilter] = useState<Filter>('all');

  const feed = useRequestFeed(
    useMemo(
      () => ({ sort: 'recent' as const, scope: 'mine' as const, authorId: userId }),
      [userId],
    ),
  );
  const toggleSave = useToggleSave();

  const items = useMemo(() => {
    const all = feed.data?.pages.flatMap((p) => p.items) ?? [];
    if (filter === 'open') return all.filter((r) => r.status === 'open');
    if (filter === 'decided') return all.filter((r) => r.decision !== null);
    return all;
  }, [feed.data, filter]);

  return (
    <Screen padded={false}>
      <ScreenHeader title="My requests" emoji="🗳️" />

      <FlatList
        data={items}
        keyExtractor={(item) => item.id}
        ListHeaderComponent={
          <View style={{ paddingBottom: theme.spacing.sm }}>
            <SegmentedControl
              options={[
                { value: 'all', label: 'All', emoji: '📋' },
                { value: 'open', label: 'Open', emoji: '🗳️' },
                { value: 'decided', label: 'Decided', emoji: '✅' },
              ]}
              value={filter}
              onChange={setFilter}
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
        ListEmptyComponent={
          feed.isLoading ? (
            <View style={{ gap: theme.spacing.md }}>
              <RequestCardSkeleton />
              <RequestCardSkeleton />
            </View>
          ) : feed.isError ? (
            <ErrorState
              message={describeError(feed.error, 'We could not load your requests.')}
              onRetry={() => void feed.refetch()}
            />
          ) : filter !== 'all' ? (
            <EmptyState
              emoji="🔍"
              title={filter === 'open' ? 'Nothing open right now' : 'Nothing decided yet'}
              message={
                filter === 'open'
                  ? 'All your requests have finished voting.'
                  : 'Record what you decided on a finished request and it will show up here.'
              }
              compact
            />
          ) : (
            <EmptyState
              emoji="🌱"
              title="You have not asked anything yet"
              message="Post the thing you are hesitating over and let the community weigh in."
              actionLabel="Ask the community"
              onAction={() => router.push('/(tabs)/create')}
            />
          )
        }
        renderItem={({ item }) => (
          <RequestCard
            request={item}
            viewerId={userId}
            hideAuthor
            onToggleSave={(request) => toggleSave.mutate(request)}
          />
        )}
      />
    </Screen>
  );
}
