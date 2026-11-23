import React from 'react';
import { View } from 'react-native';
import * as Localization from 'expo-localization';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';

import {
  Banner,
  Card,
  Screen,
  ScreenHeader,
  Section,
  SheetOption,
  Skeleton,
  Text,
} from '@/components/ui';
import { CURRENCIES } from '@/constants';
import { qk } from '@/lib/query-keys';
import { getSupabase } from '@/lib/supabase';
import { updateProfile } from '@/services/social';
import { useAuthStore, useUserId } from '@/store/auth';
import { useTheme } from '@/theme';
import type { UserPreferencesRow } from '@/types/database';
import { formatDate, formatMoney } from '@/utils/format';
import { haptics } from '@/utils/haptics';

/**
 * Languages the UI claims to support.
 *
 * Only English ships with real copy today. The others are listed so the
 * preference can be stored and a translation added later without a
 * schema change - and they are labelled honestly rather than pretending
 * to be finished.
 */
const LANGUAGES = [
  { code: 'en', label: 'English', emoji: '🇬🇧', ready: true },
  { code: 'es', label: 'Español', emoji: '🇪🇸', ready: false },
  { code: 'fr', label: 'Français', emoji: '🇫🇷', ready: false },
  { code: 'de', label: 'Deutsch', emoji: '🇩🇪', ready: false },
  { code: 'pt', label: 'Português', emoji: '🇵🇹', ready: false },
  { code: 'hi', label: 'हिन्दी', emoji: '🇮🇳', ready: false },
  { code: 'tr', label: 'Türkçe', emoji: '🇹🇷', ready: false },
];

export default function LanguageSettingsScreen() {
  const theme = useTheme();
  const userId = useUserId();
  const profile = useAuthStore((s) => s.profile);
  const setProfile = useAuthStore((s) => s.setProfile);
  const queryClient = useQueryClient();

  const deviceLocale = Localization.getLocales()[0];

  const prefs = useQuery({
    queryKey: qk.profile.preferences(userId ?? 'none'),
    queryFn: async () => {
      const { data, error } = await getSupabase()
        .from('user_preferences')
        .select('*')
        .eq('user_id', userId!)
        .maybeSingle();
      if (error) throw error;
      return data;
    },
    enabled: Boolean(userId),
  });

  const updatePrefs = useMutation({
    mutationFn: async (patch: Partial<UserPreferencesRow>) => {
      const { data, error } = await getSupabase()
        .from('user_preferences')
        .upsert({ user_id: userId!, ...patch }, { onConflict: 'user_id' })
        .select('*')
        .single();
      if (error) throw error;
      return data;
    },
    onSuccess: (data) => queryClient.setQueryData(qk.profile.preferences(userId!), data),
  });

  const setCurrency = useMutation({
    mutationFn: (currency: string) => updateProfile(userId!, { default_currency: currency }),
    onSuccess: (updated) => {
      setProfile(updated);
      updatePrefs.mutate({ currency: updated.default_currency });
    },
  });

  const sample = 1234.5;

  return (
    <Screen scroll padded={false}>
      <ScreenHeader title="Language and region" emoji="🌍" />

      <View style={{ paddingHorizontal: theme.spacing.md, gap: theme.spacing.lg }}>
        <Card style={{ gap: 4 }}>
          <Text variant="subhead" tone="secondary">
            Detected on this device
          </Text>
          <Text variant="bodyStrong">
            {deviceLocale?.languageCode ?? 'en'}
            {deviceLocale?.regionCode ? `-${deviceLocale.regionCode}` : ''}
          </Text>
          <Text variant="caption" tone="tertiary">
            Dates and numbers follow your device. Example: {formatDate(new Date().toISOString())} ·{' '}
            {formatMoney(sample, profile?.default_currency ?? 'USD')}
          </Text>
        </Card>

        <Section title="Language" emoji="🗣️">
          {prefs.isLoading ? (
            <Skeleton height={200} radius={theme.radius.xl} />
          ) : (
            <Card padded={false}>
              {LANGUAGES.map((language) => (
                <SheetOption
                  key={language.code}
                  label={language.label}
                  emoji={language.emoji}
                  description={language.ready ? 'Fully translated' : 'Not translated yet'}
                  selected={(prefs.data?.language ?? 'en') === language.code}
                  onPress={() => {
                    haptics.select();
                    updatePrefs.mutate({ language: language.code });
                  }}
                />
              ))}
            </Card>
          )}
        </Section>

        <Banner
          tone="info"
          emoji="ℹ️"
          title="Only English is translated so far"
          message="Your choice is saved, so when a translation ships the app will pick it up. Until then the interface stays in English."
        />

        <Section title="Default currency" emoji="💱" subtitle="Used when you post a new request">
          <Card padded={false}>
            {CURRENCIES.map((currency) => (
              <SheetOption
                key={currency.code}
                label={`${currency.code} — ${currency.name}`}
                description={formatMoney(sample, currency.code)}
                selected={profile?.default_currency === currency.code}
                onPress={() => {
                  haptics.select();
                  setCurrency.mutate(currency.code);
                }}
              />
            ))}
          </Card>
        </Section>
      </View>
    </Screen>
  );
}
