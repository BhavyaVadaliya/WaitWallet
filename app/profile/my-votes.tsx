import React, { useMemo } from 'react';
import { FlatList, Pressable, StyleSheet, View } from 'react-native';
import { router } from 'expo-router';
import { useInfiniteQuery } from '@tanstack/react-query';

import {
  Badge,
  Card,
  EmptyState,
  ErrorState,
  Screen,
  ScreenHeader,
  Skeleton,
  Text,
  VoteBar,
} from '@/components/ui';
import { qk } from '@/lib/query-keys';
import { fetchMyVotes } from '@/services/votes';
import { useUserId } from '@/store/auth';
import { useTheme } from '@/theme';
import { describeError } from '@/utils/errors';
import { formatMoney, timeAgo } from '@/utils/format';

export default function MyVotesScreen() {
  const theme = useTheme();
  const userId = useUserId();

  const votes = useInfiniteQuery({
    queryKey: qk.votes.history(userId ?? 'none'),
    initialPageParam: 0,
    queryFn: ({ pageParam }) => fetchMyVotes(userId!, pageParam as number),
    getNextPageParam: (last) => last.nextPage,
    enabled: Boolean(userId),
  });

  const items = useMemo(() => votes.data?.pages.flatMap((page) => page.items) ?? [], [votes.data]);

  return (
    <Screen padded={false}>
      <ScreenHeader title="My votes" emoji="👍" subtitle="What you told other people" />

      <FlatList
        data={items}
        keyExtractor={(item) => `${item.request_id}-${item.voter_id}`}
        contentContainerStyle={{
          paddingHorizontal: theme.spacing.md,
          paddingBottom: theme.spacing.xxl,
          gap: theme.spacing.sm,
        }}
        showsVerticalScrollIndicator={false}
        onEndReachedThreshold={0.6}
        onEndReached={() => {
          if (votes.hasNextPage && !votes.isFetchingNextPage) void votes.fetchNextPage();
        }}
        ListEmptyComponent={
          votes.isLoading ? (
            <View style={{ gap: theme.spacing.sm }}>
              {[0, 1, 2].map((key) => (
                <Skeleton key={key} height={120} radius={theme.radius.xl} />
              ))}
            </View>
          ) : votes.isError ? (
            <ErrorState
              message={describeError(votes.error, 'We could not load your votes.')}
              onRetry={() => void votes.refetch()}
            />
          ) : (
            <EmptyState
              emoji="🗳️"
              title="You have not voted yet"
              message="Helping other people decide is the fastest way to build a reputation here."
              actionLabel="Browse requests"
              onAction={() => router.push('/(tabs)/explore')}
            />
          )
        }
        renderItem={({ item }) => {
          const request = item.request as unknown as {
            id: string;
            title: string;
            price: number;
            currency: string;
            buy_votes: number;
            wait_votes: number;
            status: string;
            decision: string | null;
            blind_voting: boolean;
          } | null;

          if (!request) return null;

          const agreed =
            request.decision === null
              ? null
              : (item.choice === 'buy' && request.decision === 'purchased') ||
                (item.choice === 'wait' && request.decision === 'not_purchased');

          return (
            <Pressable
              accessibilityRole="button"
              accessibilityLabel={`Open ${request.title}`}
              onPress={() => router.push(`/requests/${request.id}`)}
            >
              <Card style={{ gap: theme.spacing.sm }}>
                <View style={styles.row}>
                  <Text variant="bodyStrong" style={{ flex: 1 }} numberOfLines={2}>
                    {request.title}
                  </Text>
                  <Badge
                    label={item.choice === 'buy' ? 'You said BUY' : 'You said WAIT'}
                    emoji={item.choice === 'buy' ? '👍' : '⏳'}
                    tone={item.choice === 'buy' ? 'buy' : 'wait'}
                    size="sm"
                  />
                </View>

                <Text variant="subhead" tone="secondary">
                  {formatMoney(request.price, request.currency)} · voted {timeAgo(item.created_at)}
                </Text>

                {item.reason ? (
                  <Text variant="caption" tone="tertiary" numberOfLines={2}>
                    “{item.reason}”
                  </Text>
                ) : null}

                <VoteBar
                  buy={request.buy_votes}
                  wait={request.wait_votes}
                  compact
                  showLegend={false}
                />

                {agreed !== null ? (
                  <Text
                    variant="caption"
                    color={agreed ? theme.colors.buy : theme.colors.textTertiary}
                  >
                    {agreed ? '✅ They did what you suggested' : '↔️ They went the other way'}
                  </Text>
                ) : null}
              </Card>
            </Pressable>
          );
        }}
      />
    </Screen>
  );
}

const styles = StyleSheet.create({
  row: { flexDirection: 'row', alignItems: 'flex-start', gap: 10 },
});
