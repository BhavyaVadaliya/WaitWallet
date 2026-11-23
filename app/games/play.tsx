import React, { useMemo, useState } from 'react';
import { StyleSheet, View } from 'react-native';
import { Image } from 'expo-image';
import { router, useLocalSearchParams } from 'expo-router';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';

import {
  Banner,
  Button,
  Card,
  EmptyState,
  ErrorState,
  Input,
  LoadingState,
  Screen,
  ScreenHeader,
  Text,
} from '@/components/ui';
import { appConfig } from '@/constants/config';
import { qk } from '@/lib/query-keys';
import { fetchGameRound, previewPoints, submitGameRun } from '@/services/games';
import { useUserId } from '@/store/auth';
import { useTheme } from '@/theme';
import { describeError } from '@/utils/errors';
import { formatMoney } from '@/utils/format';
import { haptics } from '@/utils/haptics';

export default function PlayGameScreen() {
  const theme = useTheme();
  const params = useLocalSearchParams<{ daily?: string }>();
  const isDaily = params.daily === '1';

  const userId = useUserId();
  const queryClient = useQueryClient();

  const [index, setIndex] = useState(0);
  const [guess, setGuess] = useState('');
  const [revealed, setRevealed] = useState(false);
  const [guesses, setGuesses] = useState<{ gameId: string; guess: number }[]>([]);

  const round = useQuery({
    queryKey: [...qk.games.round, isDaily],
    queryFn: () => fetchGameRound(appConfig.limits.gameRounds),
    // A fresh set of products each time the screen mounts.
    staleTime: 0,
    gcTime: 0,
  });

  const products = round.data ?? [];
  const product = products[index];
  const isLast = index === products.length - 1;

  const parsedGuess = useMemo(() => {
    const value = Number(guess.replace(/[^0-9.,]/g, '').replace(',', '.'));
    return Number.isFinite(value) && value > 0 ? value : null;
  }, [guess]);

  const submit = useMutation({
    mutationFn: (finalGuesses: { gameId: string; guess: number }[]) =>
      submitGameRun(finalGuesses, isDaily),
    onSuccess: (run) => {
      haptics.success();
      if (userId) {
        void queryClient.invalidateQueries({ queryKey: qk.games.history(userId) });
        void queryClient.invalidateQueries({ queryKey: qk.games.dailyPlayed(userId) });
      }
      void queryClient.invalidateQueries({ queryKey: qk.games.all });
      router.replace({ pathname: '/games/results', params: { runId: run.id } });
    },
  });

  const lockIn = () => {
    if (!product || parsedGuess === null) return;
    haptics.press();
    setRevealed(true);
    setGuesses((prev) => [...prev, { gameId: product.id, guess: parsedGuess }]);
  };

  const next = () => {
    if (isLast) {
      submit.mutate(guesses);
      return;
    }
    setIndex((i) => i + 1);
    setGuess('');
    setRevealed(false);
  };

  if (round.isLoading) {
    return (
      <Screen padded={false}>
        <ScreenHeader title="Price game" emoji="🎯" />
        <LoadingState label="Picking products…" />
      </Screen>
    );
  }

  if (round.isError) {
    return (
      <Screen padded={false}>
        <ScreenHeader title="Price game" emoji="🎯" />
        <ErrorState
          message={describeError(round.error, 'We could not start a game.')}
          onRetry={() => void round.refetch()}
        />
      </Screen>
    );
  }

  if (products.length === 0) {
    return (
      <Screen padded={false}>
        <ScreenHeader title="Price game" emoji="🎯" />
        <EmptyState
          emoji="📦"
          title="No game products yet"
          message="An administrator needs to add some products before the game can run. Try the seed data in supabase/seed.sql."
          actionLabel="Back"
          onAction={() => router.back()}
        />
      </Screen>
    );
  }

  if (!product) return null;

  const points =
    revealed && parsedGuess !== null ? previewPoints(parsedGuess, Number(product.actual_price)) : 0;

  const difference =
    revealed && parsedGuess !== null ? parsedGuess - Number(product.actual_price) : 0;

  return (
    <Screen scroll padded={false}>
      <ScreenHeader
        title={isDaily ? 'Daily challenge' : 'Practice round'}
        emoji="🎯"
        subtitle={`Round ${index + 1} of ${products.length}`}
      />

      <View style={{ paddingHorizontal: theme.spacing.md, gap: theme.spacing.md }}>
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
              width: `${((index + (revealed ? 1 : 0)) / products.length) * 100}%`,
              height: '100%',
              backgroundColor: theme.colors.primary,
            }}
          />
        </View>

        <Card style={{ gap: theme.spacing.ms }}>
          {product.image_url ? (
            <Image
              source={{ uri: product.image_url }}
              style={[styles.image, { borderRadius: theme.radius.lg }]}
              contentFit="cover"
              transition={200}
              accessibilityIgnoresInvertColors
            />
          ) : (
            <View
              style={[
                styles.imageFallback,
                { backgroundColor: theme.colors.surfaceMuted, borderRadius: theme.radius.lg },
              ]}
            >
              <Text style={{ fontSize: 52 }}>🛍️</Text>
            </View>
          )}

          <Text variant="title3" align="center">
            {product.title}
          </Text>

          {product.hint ? (
            <Text variant="subhead" tone="secondary" align="center">
              💡 {product.hint}
            </Text>
          ) : null}
        </Card>

        {!revealed ? (
          <>
            <Input
              label="Guess the Price!"
              placeholder="0.00"
              prefix={product.currency}
              keyboardType="decimal-pad"
              value={guess}
              onChangeText={setGuess}
              autoFocus
              hint="Closer guesses score more. A wild guess scores zero."
            />
            <Button
              label="Lock Guess 🔒"
              size="lg"
              fullWidth
              disabled={parsedGuess === null}
              onPress={lockIn}
            />
          </>
        ) : (
          <>
            <Card
              elevation={0}
              style={{
                backgroundColor:
                  points >= 80
                    ? theme.colors.successSoft
                    : points >= 40
                      ? theme.colors.warningSoft
                      : theme.colors.dangerSoft,
                borderColor:
                  points >= 80
                    ? theme.colors.success
                    : points >= 40
                      ? theme.colors.warning
                      : theme.colors.danger,
                borderWidth: 1,
                gap: 6,
                alignItems: 'center',
              }}
            >
              <Text
                variant="title1"
                color={points >= 80 ? theme.colors.success : theme.colors.text}
              >
                {points >= 80 ? 'Correct! 🎯' : points >= 40 ? 'Close! 🙂' : 'Not quite! 😅'}
              </Text>
              <Text variant="title2" color={theme.colors.primary}>
                +{points} pts earned!
              </Text>
              <Text variant="callout" tone="secondary" align="center">
                Your Guess: {formatMoney(parsedGuess ?? 0, product.currency)} vs Actual:{' '}
                {formatMoney(Number(product.actual_price), product.currency)}
              </Text>
              <Text variant="caption" tone="tertiary">
                {difference === 0
                  ? 'Exactly right.'
                  : difference > 0
                    ? `You were ${formatMoney(Math.abs(difference), product.currency)} over.`
                    : `You were ${formatMoney(Math.abs(difference), product.currency)} under.`}
              </Text>
            </Card>

            <Button
              label={isLast ? 'See my score 🏁' : 'Next round →'}
              size="lg"
              fullWidth
              loading={submit.isPending}
              onPress={next}
            />
          </>
        )}

        {submit.isError ? (
          <Banner
            tone="danger"
            emoji="⚠️"
            title={describeError(submit.error, 'We could not save your run.')}
          />
        ) : null}

        <Text variant="caption" tone="tertiary" align="center">
          Your score is calculated on the server from the seeded prices, so it is the same for
          everyone.
        </Text>
      </View>
    </Screen>
  );
}

const styles = StyleSheet.create({
  image: { width: '100%', height: 200 },
  imageFallback: { width: '100%', height: 160, alignItems: 'center', justifyContent: 'center' },
});
