import React, { useMemo, useState } from 'react';
import { StyleSheet, View } from 'react-native';
import { router, useLocalSearchParams } from 'expo-router';

import {
  Badge,
  Banner,
  Button,
  Card,
  Screen,
  ScreenHeader,
  SheetOption,
  Text,
} from '@/components/ui';
import {
  ADVISOR_QUESTIONS,
  deriveDefaultAnswersFromContext,
  runAdvisor,
  type AdvisorAnswers,
  type AdvisorResult,
  type RequestAdvisorContext,
} from '@/features/advisor/advisor';
import { useTheme } from '@/theme';
import { haptics } from '@/utils/haptics';

/**
 * The offline advisor.
 *
 * Everything here runs on the device. There is no API key, no network
 * call and no cost, which is why it keeps working with no backend
 * configured at all.
 */
export default function AdvisorScreen() {
  const theme = useTheme();
  const params = useLocalSearchParams<{
    price?: string;
    currency?: string;
    budget?: string;
    urgency?: 'low' | 'medium' | 'high';
    buyVotes?: string;
    waitVotes?: string;
  }>();

  const context = useMemo<RequestAdvisorContext | undefined>(() => {
    if (!params.price && !params.budget && !params.buyVotes) return undefined;
    return {
      price: params.price ? Number(params.price) : null,
      currency: params.currency ?? null,
      budget: params.budget ? Number(params.budget) : null,
      urgency: params.urgency ?? null,
      buyVotes: params.buyVotes ? Number(params.buyVotes) : null,
      waitVotes: params.waitVotes ? Number(params.waitVotes) : null,
    };
  }, [params]);

  const [step, setStep] = useState(0);
  const [answers, setAnswers] = useState<Partial<AdvisorAnswers>>(() =>
    deriveDefaultAnswersFromContext(context),
  );
  const [result, setResult] = useState<AdvisorResult | null>(null);

  const question = ADVISOR_QUESTIONS[step];
  const progress = (step / ADVISOR_QUESTIONS.length) * 100;

  const choose = (value: string) => {
    if (!question) return;
    haptics.select();

    const next = { ...answers, [question.key]: value } as Partial<AdvisorAnswers>;
    setAnswers(next);

    if (step + 1 < ADVISOR_QUESTIONS.length) {
      setStep(step + 1);
      return;
    }

    // Every question is answered by construction at this point.
    const outcome = runAdvisor(next as AdvisorAnswers, context);
    setResult(outcome);
    haptics.success();
  };

  const restart = () => {
    setAnswers(deriveDefaultAnswersFromContext(context));
    setResult(null);
    setStep(0);
  };

  // ---- Result -------------------------------------------------------
  if (result) {
    const tone = result.verdict === 'BUY' ? 'buy' : result.verdict === 'WAIT' ? 'wait' : 'info';

    return (
      <Screen scroll padded={false}>
        <ScreenHeader title="Your recommendation" emoji="🤖" />

        <View style={{ paddingHorizontal: theme.spacing.md, gap: theme.spacing.md }}>
          <Card style={{ alignItems: 'center', gap: theme.spacing.sm }}>
            <Text style={{ fontSize: 56, lineHeight: 68 }}>{result.emoji}</Text>
            <Badge label={result.verdict} tone={tone} />
            <Text variant="title3" align="center">
              {result.headline}
            </Text>

            <View style={{ width: '100%', gap: 6, marginTop: theme.spacing.sm }}>
              <View style={styles.scoreLabels}>
                <Text variant="caption" tone="tertiary">
                  Wait
                </Text>
                <Text variant="caption" tone="secondary">
                  Case for buying: {result.score}/100
                </Text>
                <Text variant="caption" tone="tertiary">
                  Buy
                </Text>
              </View>
              <View
                style={{
                  height: 10,
                  borderRadius: 5,
                  backgroundColor: theme.colors.surfaceMuted,
                  overflow: 'hidden',
                }}
              >
                <View
                  style={{
                    width: `${result.score}%`,
                    height: '100%',
                    backgroundColor:
                      result.score >= 66
                        ? theme.colors.buy
                        : result.score <= 44
                          ? theme.colors.wait
                          : theme.colors.info,
                  }}
                />
              </View>
            </View>
          </Card>

          {result.pros.length > 0 ? (
            <Card>
              <Text variant="headline">✅ In favour</Text>
              <View style={{ gap: 6, marginTop: 8 }}>
                {result.pros.map((item) => (
                  <Text key={item} variant="callout" tone="secondary">
                    • {item}
                  </Text>
                ))}
              </View>
            </Card>
          ) : null}

          {result.cons.length > 0 ? (
            <Card>
              <Text variant="headline">⚠️ Worth weighing</Text>
              <View style={{ gap: 6, marginTop: 8 }}>
                {result.cons.map((item) => (
                  <Text key={item} variant="callout" tone="secondary">
                    • {item}
                  </Text>
                ))}
              </View>
            </Card>
          ) : null}

          <Card elevation={0} style={{ backgroundColor: theme.colors.primarySoft }}>
            <Text variant="bodyStrong">💡 Next step</Text>
            <Text variant="callout" tone="secondary" style={{ marginTop: 4 }}>
              {result.suggestion}
            </Text>
          </Card>

          <Banner
            tone="warning"
            emoji="ℹ️"
            title="Decision support, not financial advice"
            message={result.disclaimer}
          />

          <Button
            label="Ask the community too 👥"
            size="lg"
            fullWidth
            onPress={() => router.replace('/(tabs)/create')}
          />
          <Button label="Start over" variant="outline" fullWidth onPress={restart} />
          <Button label="Close" variant="ghost" fullWidth onPress={() => router.back()} />
        </View>
      </Screen>
    );
  }

  // ---- Questions ----------------------------------------------------
  if (!question) return null;

  return (
    <Screen scroll padded={false}>
      <ScreenHeader
        title="Purchase advisor"
        emoji="🤖"
        subtitle={`Question ${step + 1} of ${ADVISOR_QUESTIONS.length}`}
        onBack={() => (step === 0 ? router.back() : setStep(step - 1))}
      />

      <View style={{ paddingHorizontal: theme.spacing.md, gap: theme.spacing.lg }}>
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
              width: `${Math.max(progress, 4)}%`,
              height: '100%',
              backgroundColor: theme.colors.primary,
            }}
          />
        </View>

        <View style={{ alignItems: 'center', gap: theme.spacing.xs }}>
          <Text style={{ fontSize: 48, lineHeight: 58 }}>{question.emoji}</Text>
          <Text variant="title2" align="center">
            {question.question}
          </Text>
          <Text variant="subhead" tone="secondary" align="center">
            {question.help}
          </Text>
        </View>

        <Card padded={false}>
          {question.options.map((option) => (
            <SheetOption
              key={option.value}
              label={option.label}
              selected={answers[question.key] === option.value}
              onPress={() => choose(option.value)}
            />
          ))}
        </Card>

        <Text variant="caption" tone="tertiary" align="center">
          Runs entirely on your device. Nothing is sent anywhere. 🔒
        </Text>
      </View>
    </Screen>
  );
}

const styles = StyleSheet.create({
  scoreLabels: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
  },
});
