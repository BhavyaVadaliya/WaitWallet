import React from 'react';
import { ScrollView, StyleSheet, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { env } from '@/constants/config';
import { useTheme } from '@/theme';
import { Card, Text } from './ui';

/**
 * Shown instead of the app when Supabase credentials are missing.
 *
 * This is the "safe fallback" for absent configuration: rather than
 * crashing on the first query or silently showing empty lists, the app
 * says exactly what is missing and how to fix it.
 */
export function SetupRequired() {
  const theme = useTheme();
  const insets = useSafeAreaInsets();

  const reason = env.configured ? '' : env.reason;

  const steps: { emoji: string; title: string; detail: string }[] = [
    {
      emoji: '1️⃣',
      title: 'Create a free Supabase project',
      detail: 'supabase.com — the free tier is enough for development and small deployments.',
    },
    {
      emoji: '2️⃣',
      title: 'Run the migrations',
      detail:
        'Apply everything in supabase/migrations in order, then supabase/seed.sql. ' +
        'With the Supabase CLI: supabase db reset',
    },
    {
      emoji: '3️⃣',
      title: 'Copy .env.example to .env',
      detail:
        'Fill in EXPO_PUBLIC_SUPABASE_URL and EXPO_PUBLIC_SUPABASE_ANON_KEY from ' +
        'Project Settings → API. The anon key is safe to ship; the service-role key is not.',
    },
    {
      emoji: '4️⃣',
      title: 'Restart the dev server',
      detail: 'npx expo start --clear — environment variables are inlined at bundle time.',
    },
  ];

  return (
    <View style={{ flex: 1, backgroundColor: theme.colors.background }}>
      <ScrollView
        contentContainerStyle={{
          padding: theme.spacing.md,
          paddingTop: insets.top + theme.spacing.xl,
          paddingBottom: insets.bottom + theme.spacing.xl,
          gap: theme.spacing.md,
        }}
      >
        <View style={styles.header}>
          <Text style={styles.logo}>💚</Text>
          <Text variant="title1" align="center">
            WaitWallet needs setting up
          </Text>
          <Text variant="callout" tone="secondary" align="center">
            The app is installed correctly — it just has no backend to talk to yet.
          </Text>
        </View>

        {reason ? (
          <Card>
            <Text variant="subhead" color={theme.colors.danger}>
              {reason}
            </Text>
          </Card>
        ) : null}

        {steps.map((step) => (
          <Card key={step.title}>
            <View style={{ flexDirection: 'row', gap: theme.spacing.ms }}>
              <Text style={{ fontSize: 20 }}>{step.emoji}</Text>
              <View style={{ flex: 1, gap: 4 }}>
                <Text variant="bodyStrong">{step.title}</Text>
                <Text variant="subhead" tone="secondary">
                  {step.detail}
                </Text>
              </View>
            </View>
          </Card>
        ))}

        <Text variant="caption" tone="tertiary" align="center">
          Full instructions are in docs/SETUP.md
        </Text>
      </ScrollView>
    </View>
  );
}

const styles = StyleSheet.create({
  header: { alignItems: 'center', gap: 8, marginBottom: 8 },
  logo: { fontSize: 56, lineHeight: 66 },
});
