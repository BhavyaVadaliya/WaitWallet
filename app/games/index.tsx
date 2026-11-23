import React from 'react';
import { Pressable, StyleSheet, View } from 'react-native';
import { router } from 'expo-router';
import { useQuery } from '@tanstack/react-query';
import { Trophy } from 'lucide-react-native';

import {
  Badge,
  Banner,
  Button,
  Card,
  EmptyState,
  Screen,
  ScreenHeader,
  Skeleton,
  Text,
} from '@/components/ui';
import { qk } from '@/lib/query-keys';
import { fetchGameHistory, hasPlayedDaily } from '@/services/games';
import { useUserId } from '@/store/auth';
import { useTheme } from '@/theme';
import { formatDate, plural } from '@/utils/format';

export default function GamesHomeScreen() {
  const theme = useTheme();
  const userId = useUserId();

  const daily = useQuery({
    queryKey: qk.games.dailyPlayed(userId ?? 'none'),
    queryFn: () => hasPlayedDaily(userId!),
    enabled: Boolean(userId),
  });

  const history = useQuery({
    queryKey: qk.games.history(userId ?? 'none'),
    queryFn: () => fetchGameHistory(userId!, 10),
    enabled: Boolean(userId),
  });

  const best = history.data?.reduce((max, run) => Math.max(max, run.score), 0) ?? 0;
  const played = history.data?.length ?? 0;

  return (
    <Screen scroll padded={false}>
      <ScreenHeader
        title="Price game"
        emoji="🎯"
        subtitle="How well do you know what things cost?"
      />

      <View style={{ paddingHorizontal: theme.spacing.md, gap: theme.spacing.md }}>
        <Card
          elevation={0}
          style={{ backgroundColor: theme.colors.primarySoft, gap: theme.spacing.ms }}
        >
          <Text variant="title3">🔥 Daily challenge</Text>
          <Text variant="callout" tone="secondary">
            Five products, one guess each. Closer guesses score more. One daily run per day.
          </Text>

          {daily.isLoading ? (
            <Skeleton height={48} radius={theme.radius.md} />
          ) : daily.data ? (
            <>
              <Badge label="Played today" emoji="✅" tone="buy" />
              <Button
                label="Play a practice round"
                variant="secondary"
                fullWidth
                onPress={() => router.push({ pathname: '/games/play', params: { daily: '0' } })}
              />
            </>
          ) : (
            <Button
              label="Play today's challenge 🎯"
              size="lg"
              fullWidth
              onPress={() => router.push({ pathname: '/games/play', params: { daily: '1' } })}
            />
          )}
        </Card>

        <View style={styles.statRow}>
          <Card style={{ flex: 1, alignItems: 'center', gap: 2 }}>
            <Text style={{ fontSize: 22 }}>🏅</Text>
            <Text variant="title3">{best}</Text>
            <Text variant="caption" tone="tertiary">
              Best score
            </Text>
          </Card>
          <Card style={{ flex: 1, alignItems: 'center', gap: 2 }}>
            <Text style={{ fontSize: 22 }}>🎮</Text>
            <Text variant="title3">{played}</Text>
            <Text variant="caption" tone="tertiary">
              {plural(played, 'run')} played
            </Text>
          </Card>
        </View>

        <Pressable
          accessibilityRole="button"
          accessibilityLabel="Open the leaderboard"
          onPress={() => router.push('/games/leaderboard')}
        >
          <Card style={{ flexDirection: 'row', alignItems: 'center', gap: 12 }}>
            <View
              style={[
                styles.icon,
                { backgroundColor: theme.colors.warningSoft, borderRadius: theme.radius.md },
              ]}
            >
              <Trophy size={20} color={theme.colors.warning} />
            </View>
            <View style={{ flex: 1 }}>
              <Text variant="bodyStrong">🏆 Leaderboard</Text>
              <Text variant="subhead" tone="secondary">
                See how you stack up today and this week
              </Text>
            </View>
            <Text variant="headline" tone="tertiary">
              ›
            </Text>
          </Card>
        </Pressable>

        <Banner
          tone="info"
          emoji="ℹ️"
          title="About these prices"
          message={
            'Game prices are editorial reference values chosen to make the game playable. ' +
            'They are not live market prices and should not be used to judge a real purchase.'
          }
        />

        {/* ---- Recent runs ---- */}
        <View style={{ gap: theme.spacing.sm }}>
          <Text variant="headline">📜 Your recent runs</Text>

          {history.isLoading ? (
            <View style={{ gap: theme.spacing.sm }}>
              {[0, 1].map((key) => (
                <Skeleton key={key} height={64} radius={theme.radius.lg} />
              ))}
            </View>
          ) : (history.data?.length ?? 0) === 0 ? (
            <EmptyState
              emoji="🎯"
              title="No runs yet"
              message="Play your first round and your scores will show up here."
              compact
            />
          ) : (
            history.data!.map((run) => (
              <Card key={run.id} style={{ flexDirection: 'row', alignItems: 'center', gap: 12 }}>
                <Text style={{ fontSize: 22 }}>
                  {run.score >= 400 ? '🔥' : run.score >= 250 ? '👍' : '🙂'}
                </Text>
                <View style={{ flex: 1 }}>
                  <Text variant="bodyStrong">
                    {run.score} points
                    {run.is_daily ? ' · daily' : ''}
                  </Text>
                  <Text variant="caption" tone="tertiary">
                    {formatDate(run.created_at)} · {run.rounds_played}{' '}
                    {plural(run.rounds_played, 'round')}
                    {run.accuracy !== null ? ` · ${Math.round(run.accuracy)}% accurate` : ''}
                  </Text>
                </View>
              </Card>
            ))
          )}
        </View>
      </View>
    </Screen>
  );
}

const styles = StyleSheet.create({
  statRow: { flexDirection: 'row', gap: 12 },
  icon: { width: 44, height: 44, alignItems: 'center', justifyContent: 'center' },
});
