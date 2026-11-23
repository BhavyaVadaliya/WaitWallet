import React, { useMemo, useState } from 'react';
import { FlatList, Pressable, StyleSheet, View } from 'react-native';
import { router } from 'expo-router';
import { useQuery } from '@tanstack/react-query';

import {
  Badge,
  Banner,
  Card,
  EmptyState,
  ErrorState,
  Screen,
  ScreenHeader,
  SegmentedControl,
  Skeleton,
  Text,
} from '@/components/ui';
import { fetchDecisionHistory } from '@/services/insights';
import { useUserId } from '@/store/auth';
import { useTheme } from '@/theme';
import type { DecisionOutcome } from '@/types/database';
import { describeError } from '@/utils/errors';
import { formatDate, formatMoney } from '@/utils/format';

type Filter = 'all' | DecisionOutcome;

const META: Record<
  DecisionOutcome,
  { label: string; emoji: string; tone: 'buy' | 'wait' | 'info' }
> = {
  purchased: { label: 'Purchased', emoji: '🛍️', tone: 'buy' },
  not_purchased: { label: 'Passed / Saved ⭐', emoji: '⏳', tone: 'wait' },
  considering: { label: 'Still Thinking', emoji: '🤔', tone: 'info' },
};

export default function DecisionHistoryScreen() {
  const theme = useTheme();
  const userId = useUserId();
  const [filter, setFilter] = useState<Filter>('all');

  const history = useQuery({
    queryKey: ['decision-history', userId],
    queryFn: () => fetchDecisionHistory(userId!),
    enabled: Boolean(userId),
  });

  const items = useMemo(() => {
    const all = history.data ?? [];
    return filter === 'all' ? all : all.filter((row) => row.decision === filter);
  }, [history.data, filter]);

  return (
    <Screen padded={false}>
      <ScreenHeader title="Decision history" emoji="📜" subtitle="What you actually did" />

      <FlatList
        data={items}
        keyExtractor={(item) => item.id}
        ListHeaderComponent={
          <View style={{ gap: theme.spacing.sm, paddingBottom: theme.spacing.sm }}>
            <SegmentedControl
              options={[
                { value: 'all', label: 'All', emoji: '📋' },
                { value: 'purchased', label: 'Purchased', emoji: '🛍️' },
                { value: 'not_purchased', label: 'Passed / Saved ⭐', emoji: '⏳' },
                { value: 'considering', label: 'Still Thinking', emoji: '🤔' },
              ]}
              value={filter}
              onChange={setFilter}
              scrollable
            />
            <Banner
              tone="info"
              emoji="ℹ️"
              title="These are your own records"
              message="WaitWallet has no access to your bank. Everything here is what you told it."
            />
          </View>
        }
        contentContainerStyle={{
          paddingHorizontal: theme.spacing.md,
          paddingBottom: theme.spacing.xxl,
          gap: theme.spacing.sm,
        }}
        showsVerticalScrollIndicator={false}
        ListEmptyComponent={
          history.isLoading ? (
            <View style={{ gap: theme.spacing.sm }}>
              {[0, 1, 2].map((key) => (
                <Skeleton key={key} height={92} radius={theme.radius.xl} />
              ))}
            </View>
          ) : history.isError ? (
            <ErrorState
              message={describeError(history.error, 'We could not load your history.')}
              onRetry={() => void history.refetch()}
            />
          ) : (
            <EmptyState
              emoji="📜"
              title="No decisions recorded yet"
              message="When voting ends on one of your requests, record what you decided. That is what builds this history."
              actionLabel="See my requests"
              onAction={() => router.push('/profile/my-requests')}
              compact
            />
          )
        }
        renderItem={({ item }) => {
          const decision = item.decision as DecisionOutcome | null;
          const meta = decision ? META[decision] : null;
          const category = item.category as unknown as { emoji: string; name: string } | null;

          return (
            <Pressable
              accessibilityRole="button"
              accessibilityLabel={`Open ${item.title}`}
              onPress={() => router.push(`/requests/${item.id}`)}
            >
              <Card style={{ gap: 8 }}>
                <View style={styles.row}>
                  <Text variant="bodyStrong" style={{ flex: 1 }} numberOfLines={2}>
                    {category ? `${category.emoji} ` : ''}
                    {item.title}
                  </Text>
                  {meta ? (
                    <Badge label={meta.label} emoji={meta.emoji} tone={meta.tone} size="sm" />
                  ) : null}
                </View>

                <View style={styles.row}>
                  <Text variant="title3" color={theme.colors.primary}>
                    {formatMoney(item.price, item.currency)}
                  </Text>
                  <View style={{ flex: 1 }} />
                  <Text variant="caption" tone="tertiary">
                    👍 {item.buy_votes} · ⏳ {item.wait_votes}
                  </Text>
                </View>

                {item.decision_note ? (
                  <Text variant="caption" tone="secondary">
                    “{item.decision_note}”
                  </Text>
                ) : null}

                <Text variant="caption" tone="tertiary">
                  Decided {item.decided_at ? formatDate(item.decided_at) : '—'}
                </Text>
              </Card>
            </Pressable>
          );
        }}
      />
    </Screen>
  );
}

const styles = StyleSheet.create({
  row: { flexDirection: 'row', alignItems: 'center', gap: 10 },
});
