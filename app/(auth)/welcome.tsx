import React from 'react';
import { StyleSheet, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { router } from 'expo-router';

import { Button, Card, Text, WaitWalletLogo } from '@/components/ui';
import { useTheme } from '@/theme';

const HIGHLIGHTS = [
  { emoji: '🤔', title: 'Ask before you buy', desc: 'Get honest second opinions fast' },
  { emoji: '👥', title: 'Community voting', desc: 'Friends or public decide: BUY or WAIT' },
  { emoji: '💰', title: 'Skip the regret', desc: 'Build mindful shopping habits' },
];

export default function WelcomeScreen() {
  const theme = useTheme();
  const insets = useSafeAreaInsets();

  return (
    <View
      style={[
        styles.root,
        {
          backgroundColor: theme.colors.background,
          paddingTop: insets.top + 20,
          paddingBottom: insets.bottom + 20,
        },
      ]}
    >
      <View style={styles.hero}>
        <WaitWalletLogo size={80} />
        <Text variant="title1" align="center" style={styles.brandTitle}>
          WaitWallet
        </Text>

        <View style={styles.taglineBox}>
          <Text variant="headline" align="center" style={styles.taglineSub}>
            Ask friends or the community:
          </Text>
          <View style={styles.decisionRow}>
            <View style={[styles.pillBadge, { backgroundColor: theme.colors.buySoft }]}>
              <Text variant="headline" color={theme.colors.buy} style={{ fontWeight: '700' }}>
                BUY 👍
              </Text>
            </View>
            <Text variant="headline" tone="tertiary">
              or
            </Text>
            <View style={[styles.pillBadge, { backgroundColor: theme.colors.waitSoft }]}>
              <Text variant="headline" color={theme.colors.wait} style={{ fontWeight: '700' }}>
                WAIT ⏳
              </Text>
            </View>
          </View>
        </View>
      </View>

      <View style={styles.highlights}>
        {HIGHLIGHTS.map((item) => (
          <Card key={item.title} elevation={0} style={styles.highlightCard}>
            <View style={[styles.highlightBadge, { backgroundColor: theme.colors.primarySoft }]}>
              <Text style={{ fontSize: 22 }}>{item.emoji}</Text>
            </View>
            <View style={{ flex: 1, gap: 2 }}>
              <Text variant="bodyStrong">{item.title}</Text>
              <Text variant="caption" tone="secondary">
                {item.desc}
              </Text>
            </View>
          </Card>
        ))}
      </View>

      <View style={{ gap: theme.spacing.sm, paddingHorizontal: theme.spacing.md }}>
        <Button
          label="Create an account"
          size="lg"
          fullWidth
          onPress={() => router.push('/(auth)/sign-up')}
        />
        <Button
          label="I already have one"
          variant="outline"
          size="lg"
          fullWidth
          onPress={() => router.push('/(auth)/sign-in')}
        />
        <Text variant="caption" tone="tertiary" align="center" style={{ marginTop: 4 }}>
          Free to use. No ads, no selling your data.
        </Text>
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  root: {
    flex: 1,
    justifyContent: 'space-between',
  },
  hero: {
    alignItems: 'center',
    gap: 8,
    paddingHorizontal: 24,
  },
  brandTitle: {
    fontSize: 30,
    fontFamily: 'Manrope_800ExtraBold',
    letterSpacing: -0.5,
    marginTop: 4,
  },
  taglineBox: {
    alignItems: 'center',
    gap: 8,
    marginTop: 6,
  },
  taglineSub: {
    fontSize: 16,
    fontFamily: 'Manrope_600SemiBold',
  },
  decisionRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
  },
  pillBadge: {
    paddingHorizontal: 10,
    paddingVertical: 4,
    borderRadius: 12,
  },
  highlights: {
    gap: 12,
    paddingHorizontal: 24,
  },
  highlightCard: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 14,
    padding: 14,
    borderRadius: 16,
  },
  highlightBadge: {
    width: 48,
    height: 48,
    borderRadius: 14,
    alignItems: 'center',
    justifyContent: 'center',
  },
});
