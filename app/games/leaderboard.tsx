import React, { useState } from 'react';
import { FlatList, Pressable, StyleSheet, View } from 'react-native';
import { router } from 'expo-router';
import { useQuery } from '@tanstack/react-query';

import {
  Avatar,
  EmptyState,
  ErrorState,
  Screen,
  ScreenHeader,
  SegmentedControl,
  Skeleton,
  Text,
} from '@/components/ui';
import { qk } from '@/lib/query-keys';
import { storageUrl } from '@/lib/supabase';
import { fetchLeaderboard, type LeaderboardPeriod } from '@/services/games';
import { useUserId } from '@/store/auth';
import { useTheme } from '@/theme';
import { describeError } from '@/utils/errors';

const MEDALS = ['🥇', '🥈', '🥉'];

export default function LeaderboardScreen() {
  const theme = useTheme();
  const userId = useUserId();
  const [period, setPeriod] = useState<LeaderboardPeriod>('today');

  const leaderboard = useQuery({
    queryKey: qk.games.leaderboard(period),
    queryFn: () => fetchLeaderboard(period),
  });

  return (
    <Screen padded={false}>
      <ScreenHeader title="Leaderboard" emoji="🏆" subtitle="Best single run per player" />

      <FlatList
        data={leaderboard.data ?? []}
        keyExtractor={(item) => `${item.player?.id ?? item.rank}`}
        ListHeaderComponent={
          <View style={{ paddingBottom: theme.spacing.sm }}>
            <SegmentedControl
              options={[
                { value: 'today', label: 'Today', emoji: '🔥' },
                { value: 'week', label: 'This week', emoji: '📅' },
                { value: 'all', label: 'All time', emoji: '🏅' },
              ]}
              value={period}
              onChange={setPeriod}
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
          leaderboard.isLoading ? (
            <View style={{ gap: theme.spacing.sm }}>
              {[0, 1, 2, 3].map((key) => (
                <Skeleton key={key} height={62} radius={theme.radius.lg} />
              ))}
            </View>
          ) : leaderboard.isError ? (
            <ErrorState
              message={describeError(leaderboard.error, 'We could not load the leaderboard.')}
              onRetry={() => void leaderboard.refetch()}
            />
          ) : (
            <EmptyState
              emoji="🏆"
              title={period === 'today' ? 'Nobody has played today' : 'No scores yet'}
              message="Be the first on the board."
              actionLabel="Play now"
              onAction={() => router.push({ pathname: '/games/play', params: { daily: '1' } })}
            />
          )
        }
        renderItem={({ item }) => {
          const isMe = item.player?.id === userId;
          const medal = MEDALS[item.rank - 1];

          return (
            <Pressable
              accessibilityRole="button"
              accessibilityLabel={`Rank ${item.rank}, ${item.player?.display_name ?? item.player?.username ?? 'unknown'}, ${item.score} points`}
              disabled={!item.player}
              onPress={() => item.player && router.push(`/users/${item.player.id}`)}
              style={({ pressed }) => [
                styles.row,
                {
                  backgroundColor: isMe
                    ? theme.colors.primarySoft
                    : pressed
                      ? theme.colors.surfaceMuted
                      : theme.colors.surface,
                  borderColor: isMe ? theme.colors.primaryBorder : theme.colors.border,
                  borderRadius: theme.radius.lg,
                },
              ]}
            >
              <View style={styles.rankBox}>
                <Text
                  variant={medal ? 'title3' : 'bodyStrong'}
                  tone={medal ? 'default' : 'tertiary'}
                >
                  {medal ?? item.rank}
                </Text>
              </View>

              <Avatar
                uri={storageUrl('avatars', item.player?.avatar_url)}
                name={item.player?.display_name ?? item.player?.username}
                size={38}
              />

              <View style={{ flex: 1 }}>
                <Text variant="bodyStrong" numberOfLines={1}>
                  {item.player?.display_name || item.player?.username || 'Someone'}
                  {isMe ? ' (you)' : ''}
                </Text>
                {item.accuracy !== null ? (
                  <Text variant="caption" tone="tertiary">
                    {Math.round(item.accuracy)}% accuracy
                  </Text>
                ) : null}
              </View>

              <Text variant="title3" color={theme.colors.primary}>
                {item.score}
              </Text>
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
  rankBox: { width: 32, alignItems: 'center' },
});
