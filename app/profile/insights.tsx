import React from 'react';
import { StyleSheet, View } from 'react-native';
import { router } from 'expo-router';
import { useQuery } from '@tanstack/react-query';

import {
  Banner,
  Button,
  Card,
  EmptyState,
  ErrorState,
  Screen,
  ScreenHeader,
  Section,
  Skeleton,
  Text,
} from '@/components/ui';
import { qk } from '@/lib/query-keys';
import { fetchInsights } from '@/services/insights';
import { useAuthStore, useUserId } from '@/store/auth';
import { useTheme } from '@/theme';
import { describeError } from '@/utils/errors';
import { formatMoney, formatMonth, plural } from '@/utils/format';

export default function InsightsScreen() {
  const theme = useTheme();
  const userId = useUserId();
  const profile = useAuthStore((s) => s.profile);
  const currency = profile?.default_currency ?? 'USD';

  const insights = useQuery({
    queryKey: qk.insights.summary(userId ?? 'none'),
    queryFn: () => fetchInsights(userId!, currency),
    enabled: Boolean(userId),
  });

  if (insights.isLoading) {
    return (
      <Screen scroll padded={false}>
        <ScreenHeader title="Spending insights" emoji="📊" />
        <View style={{ paddingHorizontal: theme.spacing.md, gap: theme.spacing.md }}>
          {[0, 1, 2].map((key) => (
            <Skeleton key={key} height={120} radius={theme.radius.xl} />
          ))}
        </View>
      </Screen>
    );
  }

  if (insights.isError) {
    return (
      <Screen padded={false}>
        <ScreenHeader title="Spending insights" emoji="📊" />
        <ErrorState
          message={describeError(insights.error, 'We could not work out your insights.')}
          onRetry={() => void insights.refetch()}
        />
      </Screen>
    );
  }

  const data = insights.data;

  if (!data || data.totalDecisions === 0) {
    return (
      <Screen padded={false}>
        <ScreenHeader title="Spending insights" emoji="📊" />
        <EmptyState
          emoji="📊"
          title="Nothing to show yet"
          message="Record what you decided on a few requests and your patterns will appear here."
          actionLabel="See my requests"
          onAction={() => router.push('/profile/my-requests')}
        />
      </Screen>
    );
  }

  const decidedTotal = data.purchased + data.notPurchased;
  const skipRate = decidedTotal > 0 ? Math.round((data.notPurchased / decidedTotal) * 100) : 0;
  const maxMonth = Math.max(
    1,
    ...data.byMonth.map((month) => month.purchased + month.notPurchased),
  );
  const maxCategory = Math.max(1, ...data.byCategory.map((category) => category.amount));

  return (
    <Screen scroll padded={false}>
      <ScreenHeader title="Spending insights" emoji="📊" subtitle="Based on what you recorded" />

      <View style={{ paddingHorizontal: theme.spacing.md, gap: theme.spacing.lg }}>
        {/* ---- Headline numbers ---- */}
        <View style={{ gap: theme.spacing.sm }}>
          <Card
            elevation={1}
            style={{
              backgroundColor: theme.colors.primary,
              gap: 6,
              borderRadius: theme.radius.xl,
            }}
          >
            <Text variant="subhead" color="rgba(255, 255, 255, 0.85)">
              💰 Estimated Avoided Spending
            </Text>
            <Text variant="display" color="#FFFFFF">
              {formatMoney(data.estimatedAvoided, data.currency)}
            </Text>
            <Text variant="caption" color="rgba(255, 255, 255, 0.75)">
              The asking price of {data.notPurchased} {plural(data.notPurchased, 'request')} you
              decided to skip after community feedback.
            </Text>
          </Card>

          <Card elevation={0} style={{ backgroundColor: theme.colors.buySoft, gap: 4 }}>
            <Text variant="subhead" tone="secondary">
              🛍️ Recorded spend
            </Text>
            <Text variant="title1" color={theme.colors.buy}>
              {formatMoney(data.recordedSpend, data.currency)}
            </Text>
            <Text variant="caption" tone="tertiary">
              Across {data.purchased} {plural(data.purchased, 'purchase')} you told us about.
            </Text>
          </Card>
        </View>

        <Banner
          tone="warning"
          emoji="ℹ️"
          title="These are estimates, not verified savings"
          message={
            'WaitWallet never sees your bank. "Avoided" is the listed price of things you said ' +
            'you skipped — you may have bought something cheaper instead, or never have bought ' +
            'it at all. Treat it as a direction, not an accounting figure.'
          }
        />

        {/* ---- Counts ---- */}
        <Section title="Your decisions" emoji="🧮">
          <Card>
            <View style={styles.statRow}>
              <StatBlock label="Decisions" value={String(data.totalDecisions)} emoji="📋" />
              <StatBlock label="Bought" value={String(data.purchased)} emoji="🛍️" />
              <StatBlock label="Skipped" value={String(data.notPurchased)} emoji="⏳" />
              <StatBlock label="Open" value={String(data.openRequests)} emoji="🗳️" />
            </View>
          </Card>
        </Section>

        {/* ---- Skip rate ---- */}
        <Section title="How often you wait" emoji="🧘">
          <Card style={{ gap: theme.spacing.sm }}>
            <View style={styles.rowBetween}>
              <Text variant="title2">{skipRate}%</Text>
              <Text variant="subhead" tone="secondary" style={{ flex: 1, textAlign: 'right' }}>
                of your decided requests ended in skipping the purchase
              </Text>
            </View>
            <View
              style={{
                height: 12,
                borderRadius: 6,
                backgroundColor: theme.colors.buySoft,
                overflow: 'hidden',
                flexDirection: 'row',
              }}
            >
              <View
                style={{
                  width: `${skipRate}%`,
                  height: '100%',
                  backgroundColor: theme.colors.wait,
                }}
              />
            </View>
            <Text variant="caption" tone="tertiary">
              ⏳ Skipped {data.notPurchased} · 🛍️ Bought {data.purchased}
            </Text>
          </Card>
        </Section>

        {/* ---- Waiting period ---- */}
        {data.averageWaitHours !== null ? (
          <Section title="How long you take" emoji="⏰">
            <Card style={{ gap: 4 }}>
              <Text variant="title2">
                {data.averageWaitHours < 48
                  ? `${Math.round(data.averageWaitHours)} hours`
                  : `${Math.round(data.averageWaitHours / 24)} days`}
              </Text>
              <Text variant="subhead" tone="secondary">
                Average time between posting a request and recording your decision.
              </Text>
            </Card>
          </Section>
        ) : null}

        {/* ---- By category ---- */}
        {data.byCategory.length > 0 ? (
          <Section title="Where it goes" emoji="🗂️">
            <Card style={{ gap: theme.spacing.ms }}>
              {data.byCategory.slice(0, 6).map((category) => (
                <View key={category.label} style={{ gap: 6 }}>
                  <View style={styles.rowBetween}>
                    <Text variant="subhead">
                      {category.emoji} {category.label}
                    </Text>
                    <Text variant="subhead" tone="secondary">
                      {formatMoney(category.amount, data.currency, { compact: true })}
                    </Text>
                  </View>
                  <View
                    style={{
                      height: 8,
                      borderRadius: 4,
                      backgroundColor: theme.colors.surfaceMuted,
                      overflow: 'hidden',
                    }}
                  >
                    <View
                      style={{
                        width: `${Math.max((category.amount / maxCategory) * 100, 3)}%`,
                        height: '100%',
                        backgroundColor: theme.colors.primary,
                      }}
                    />
                  </View>
                  <Text variant="caption" tone="tertiary">
                    {category.count} {plural(category.count, 'decision')}
                  </Text>
                </View>
              ))}
            </Card>
          </Section>
        ) : null}

        {/* ---- Monthly trend ---- */}
        {data.byMonth.length > 0 ? (
          <Section title="Month by month" emoji="📈">
            <Card style={{ gap: theme.spacing.ms }}>
              <View style={styles.chart}>
                {data.byMonth.map((month) => {
                  const total = month.purchased + month.notPurchased;
                  const height = Math.max((total / maxMonth) * 110, 6);
                  const boughtShare = total > 0 ? month.purchased / total : 0;

                  return (
                    <View key={month.month} style={styles.chartColumn}>
                      <View
                        style={{
                          width: 26,
                          height,
                          borderRadius: 6,
                          overflow: 'hidden',
                          backgroundColor: theme.colors.wait,
                          justifyContent: 'flex-end',
                        }}
                        accessibilityLabel={`${formatMonth(`${month.month}-01`)}: ${month.purchased} bought, ${month.notPurchased} skipped`}
                      >
                        <View
                          style={{
                            height: `${boughtShare * 100}%`,
                            backgroundColor: theme.colors.buy,
                          }}
                        />
                      </View>
                      <Text variant="caption" tone="tertiary">
                        {formatMonth(`${month.month}-01`)}
                      </Text>
                    </View>
                  );
                })}
              </View>
              <View style={styles.legend}>
                <LegendDot color={theme.colors.buy} label="Bought" />
                <LegendDot color={theme.colors.wait} label="Skipped" />
              </View>
            </Card>
          </Section>
        ) : null}

        <Button
          label="See my decision history"
          variant="outline"
          fullWidth
          onPress={() => router.push('/profile/history')}
        />

        <Text variant="caption" tone="tertiary" align="center">
          Totals only include requests priced in {data.currency}. Requests in other currencies are
          counted but not summed, because converting them would invent a number.
        </Text>
      </View>
    </Screen>
  );
}

function StatBlock({ label, value, emoji }: { label: string; value: string; emoji: string }) {
  return (
    <View style={{ flex: 1, alignItems: 'center', gap: 2 }}>
      <Text style={{ fontSize: 18 }}>{emoji}</Text>
      <Text variant="headline">{value}</Text>
      <Text variant="caption" tone="tertiary" align="center">
        {label}
      </Text>
    </View>
  );
}

function LegendDot({ color, label }: { color: string; label: string }) {
  return (
    <View style={{ flexDirection: 'row', alignItems: 'center', gap: 6 }}>
      <View style={{ width: 10, height: 10, borderRadius: 5, backgroundColor: color }} />
      <Text variant="caption" tone="tertiary">
        {label}
      </Text>
    </View>
  );
}

const styles = StyleSheet.create({
  statRow: { flexDirection: 'row', alignItems: 'flex-start' },
  rowBetween: { flexDirection: 'row', alignItems: 'center', gap: 10 },
  chart: {
    flexDirection: 'row',
    alignItems: 'flex-end',
    justifyContent: 'space-around',
    height: 140,
    gap: 6,
  },
  chartColumn: { alignItems: 'center', gap: 6 },
  legend: { flexDirection: 'row', justifyContent: 'center', gap: 16 },
});
