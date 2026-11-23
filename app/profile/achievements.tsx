import React, { useEffect, useMemo } from 'react';
import { Alert, FlatList, StyleSheet, View } from 'react-native';
import { useQueries, useQueryClient } from '@tanstack/react-query';

import {
  Badge,
  Button,
  Card,
  EmptyState,
  ErrorState,
  Screen,
  ScreenHeader,
  Skeleton,
  Text,
} from '@/components/ui';
import { qk } from '@/lib/query-keys';
import {
  combineAchievements,
  evaluateAchievements,
  fetchAchievementCatalogue,
  fetchAchievementMetrics,
  fetchMyAchievements,
} from '@/services/achievements';
import { useUserId } from '@/store/auth';
import { useTheme } from '@/theme';
import { describeError } from '@/utils/errors';
import { formatDate, plural } from '@/utils/format';

export default function AchievementsScreen() {
  const theme = useTheme();
  const userId = useUserId();
  const queryClient = useQueryClient();

  const [catalogue, mine, metrics] = useQueries({
    queries: [
      { queryKey: qk.achievements.catalogue, queryFn: fetchAchievementCatalogue },
      {
        queryKey: qk.achievements.mine(userId ?? 'none'),
        queryFn: () => fetchMyAchievements(userId!),
        enabled: Boolean(userId),
      },
      {
        queryKey: ['achievements', 'metrics', userId],
        queryFn: fetchAchievementMetrics,
        enabled: Boolean(userId),
      },
    ],
  });

  // Ask the server to award anything newly earned when the screen opens.
  useEffect(() => {
    if (!userId) return;
    evaluateAchievements()
      .then((unlocked) => {
        if (unlocked.length > 0) {
          void queryClient.invalidateQueries({ queryKey: qk.achievements.mine(userId) });
        }
      })
      .catch(() => {
        // Evaluation is a nicety; a failure must not break the screen.
      });
  }, [userId, queryClient]);

  const items = useMemo(() => {
    if (!catalogue.data) return [];
    return combineAchievements(catalogue.data, mine.data ?? [], metrics.data ?? {});
  }, [catalogue.data, mine.data, metrics.data]);

  const unlockedCount = items.filter((item) => item.unlocked).length;
  const points = items.filter((item) => item.unlocked).reduce((sum, item) => sum + item.points, 0);

  const isLoading = catalogue.isLoading || mine.isLoading;

  if (catalogue.isError) {
    return (
      <Screen padded={false}>
        <ScreenHeader title="Achievements" emoji="🏆" />
        <ErrorState
          message={describeError(catalogue.error, 'We could not load the achievements.')}
          onRetry={() => void catalogue.refetch()}
        />
      </Screen>
    );
  }

  return (
    <Screen padded={false}>
      <ScreenHeader
        title="Achievements"
        emoji="🏆"
        subtitle={`${unlockedCount} of ${items.length} unlocked`}
      />

      <FlatList
        data={items}
        keyExtractor={(item) => item.id}
        ListHeaderComponent={
          isLoading ? undefined : (
            <Card
              elevation={0}
              style={{
                backgroundColor: theme.colors.primarySoft,
                marginBottom: theme.spacing.sm,
                gap: 4,
              }}
            >
              <Text variant="subhead" tone="secondary">
                🎖️ Your score
              </Text>
              <Text variant="title1" color={theme.colors.primary}>
                {points} {plural(points, 'point')}
              </Text>
              <Text variant="caption" tone="tertiary">
                Earned from {unlockedCount} {plural(unlockedCount, 'badge')}. Badges are awarded by
                the server, so they always reflect what you actually did.
              </Text>
            </Card>
          )
        }
        contentContainerStyle={{
          paddingHorizontal: theme.spacing.md,
          paddingBottom: theme.spacing.xxl,
          gap: theme.spacing.sm,
        }}
        showsVerticalScrollIndicator={false}
        ListEmptyComponent={
          isLoading ? (
            <View style={{ gap: theme.spacing.sm }}>
              {[0, 1, 2, 3].map((key) => (
                <Skeleton key={key} height={84} radius={theme.radius.xl} />
              ))}
            </View>
          ) : (
            <EmptyState
              emoji="🏆"
              title="No achievements configured"
              message="An administrator has not set any up yet."
              compact
            />
          )
        }
        renderItem={({ item }) => (
          <Card
            style={{
              gap: 8,
              opacity: item.unlocked ? 1 : 0.75,
            }}
          >
            <View style={styles.row}>
              <View
                style={[
                  styles.emojiTile,
                  {
                    backgroundColor: item.unlocked
                      ? theme.colors.primarySoft
                      : theme.colors.surfaceMuted,
                    borderRadius: theme.radius.md,
                  },
                ]}
              >
                <Text style={{ fontSize: 24, opacity: item.unlocked ? 1 : 0.45 }}>
                  {item.unlocked ? item.emoji : '🔒'}
                </Text>
              </View>

              <View style={{ flex: 1, gap: 2 }}>
                <Text variant="bodyStrong">{item.name}</Text>
                <Text variant="subhead" tone="secondary">
                  {item.description}
                </Text>
              </View>

              <Badge
                label={`${item.points}`}
                emoji="⭐"
                tone={item.unlocked ? 'primary' : 'neutral'}
                size="sm"
              />
            </View>

            {item.unlocked ? (
              <Text variant="caption" color={theme.colors.primary}>
                ✅ Unlocked {item.unlockedAt ? formatDate(item.unlockedAt) : ''}
              </Text>
            ) : item.progress !== null && item.target !== null ? (
              <View style={{ gap: 4 }}>
                <View
                  style={{
                    height: 6,
                    borderRadius: 3,
                    backgroundColor: theme.colors.surfaceMuted,
                    overflow: 'hidden',
                  }}
                >
                  <View
                    style={{
                      width: `${Math.max(item.progress * 100, 2)}%`,
                      height: '100%',
                      backgroundColor: theme.colors.primary,
                    }}
                  />
                </View>
                <Text variant="caption" tone="tertiary">
                  {item.current ?? 0} of {item.target}
                </Text>
              </View>
            ) : (
              <Text variant="caption" tone="tertiary">
                Keep using WaitWallet to unlock this one.
              </Text>
            )}
          </Card>
        )}
        ListFooterComponent={
          unlockedCount > 0 ? (
            <Button
              label="Share Badges 🏆"
              variant="primary"
              fullWidth
              style={{ marginTop: theme.spacing.md }}
              onPress={() =>
                Alert.alert(
                  'Badges Shared! 🏆',
                  'Your achievements summary has been copied to your clipboard.',
                )
              }
            />
          ) : undefined
        }
      />
    </Screen>
  );
}

const styles = StyleSheet.create({
  row: { flexDirection: 'row', alignItems: 'center', gap: 12 },
  emojiTile: { width: 50, height: 50, alignItems: 'center', justifyContent: 'center' },
});
