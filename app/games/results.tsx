import React from 'react';
import { Alert, StyleSheet, View } from 'react-native';
import { router, useLocalSearchParams } from 'expo-router';
import { useQuery } from '@tanstack/react-query';

import {
  Badge,
  Button,
  Card,
  EmptyState,
  LoadingState,
  Screen,
  ScreenHeader,
  Text,
} from '@/components/ui';
import { qk } from '@/lib/query-keys';
import { fetchGameHistory, parseScoredRounds } from '@/services/games';
import { useUserId } from '@/store/auth';
import { useTheme } from '@/theme';
import { formatMoney } from '@/utils/format';

export default function GameResultsScreen() {
  const theme = useTheme();
  const params = useLocalSearchParams<{ runId?: string }>();
  const runId = typeof params.runId === 'string' ? params.runId : undefined;
  const userId = useUserId();

  const history = useQuery({
    queryKey: qk.games.history(userId ?? 'none'),
    queryFn: () => fetchGameHistory(userId!, 20),
    enabled: Boolean(userId),
  });

  const run = history.data?.find((item) => item.id === runId) ?? history.data?.[0];

  if (history.isLoading) {
    return (
      <Screen padded={false}>
        <ScreenHeader title="Results" emoji="🏁" showBack={false} />
        <LoadingState label="Tallying your score…" />
      </Screen>
    );
  }

  if (!run) {
    return (
      <Screen padded={false}>
        <ScreenHeader title="Results" emoji="🏁" showBack={false} />
        <EmptyState
          emoji="🎯"
          title="No run to show"
          message="Play a round and your results will appear here."
          actionLabel="Play now"
          onAction={() => router.replace('/games/play')}
        />
      </Screen>
    );
  }

  const rounds = parseScoredRounds(run.rounds);
  const maxScore = run.rounds_played * 100;
  const share = maxScore > 0 ? run.score / maxScore : 0;

  const verdict =
    share >= 0.85
      ? { emoji: '🏆', title: 'Outstanding', note: 'You really know what things cost.' }
      : share >= 0.6
        ? { emoji: '🔥', title: 'Solid run', note: 'Good instincts on most of these.' }
        : share >= 0.35
          ? { emoji: '🙂', title: 'Not bad', note: 'A few of those were genuinely tricky.' }
          : { emoji: '😅', title: 'Room to grow', note: 'Prices are harder than they look.' };

  return (
    <Screen scroll padded={false}>
      <ScreenHeader title="Results" emoji="🏁" showBack={false} />

      <View style={{ paddingHorizontal: theme.spacing.md, gap: theme.spacing.md }}>
        <Card style={{ alignItems: 'center', gap: 6 }}>
          <Text style={{ fontSize: 56, lineHeight: 68 }}>{verdict.emoji}</Text>
          <Text variant="title1">{run.score}</Text>
          <Text variant="subhead" tone="secondary">
            out of {maxScore} points
          </Text>
          <Text variant="title3">{verdict.title}</Text>
          <Text variant="callout" tone="secondary" align="center">
            {verdict.note}
          </Text>
          {run.is_daily ? <Badge label="Daily challenge" emoji="🔥" tone="primary" /> : null}
          {run.accuracy !== null ? (
            <Text variant="caption" tone="tertiary">
              {Math.round(run.accuracy)}% average accuracy
            </Text>
          ) : null}
        </Card>

        <Text variant="headline">📋 Round by round</Text>

        {rounds.map((round, index) => (
          <Card key={`${round.game_id}-${index}`} style={{ gap: 6 }}>
            <View style={styles.row}>
              <Text variant="bodyStrong" style={{ flex: 1 }} numberOfLines={2}>
                {index + 1}. {round.title}
              </Text>
              <Badge
                label={`${round.points}`}
                emoji={round.points >= 80 ? '🎯' : round.points >= 40 ? '🙂' : '😅'}
                tone={round.points >= 80 ? 'buy' : round.points >= 40 ? 'warning' : 'danger'}
                size="sm"
              />
            </View>
            <View style={styles.row}>
              <Text variant="subhead" tone="secondary" style={{ flex: 1 }}>
                You said {formatMoney(round.guess, round.currency)}
              </Text>
              <Text variant="subhead">Actual {formatMoney(round.actual, round.currency)}</Text>
            </View>
          </Card>
        ))}

        <Button
          label="Share Score 🏆"
          size="lg"
          fullWidth
          onPress={() =>
            Alert.alert(
              'Score Shared! 🎯',
              `I scored ${run.score} points on WaitWallet Price Guessing Game!`,
            )
          }
        />
        <Button
          label="Next Round 🎯"
          variant="secondary"
          size="lg"
          fullWidth
          onPress={() => router.replace({ pathname: '/games/play', params: { daily: '0' } })}
        />
        <Button
          label="See the Leaderboard 🏆"
          variant="outline"
          fullWidth
          onPress={() => router.replace('/games/leaderboard')}
        />
        <Button label="Done" variant="ghost" fullWidth onPress={() => router.replace('/games')} />

        <Text variant="caption" tone="tertiary" align="center">
          Prices shown are seeded reference values for the game, not live market prices.
        </Text>
      </View>
    </Screen>
  );
}

const styles = StyleSheet.create({
  row: { flexDirection: 'row', alignItems: 'center', gap: 10 },
});
