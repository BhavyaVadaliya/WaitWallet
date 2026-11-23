import React from 'react';
import { Switch, View } from 'react-native';
import { router } from 'expo-router';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';

import {
  Banner,
  Card,
  Divider,
  Screen,
  ScreenHeader,
  Section,
  SheetOption,
  Skeleton,
  Text,
} from '@/components/ui';
import { qk } from '@/lib/query-keys';
import { getSupabase } from '@/lib/supabase';
import { updateProfile } from '@/services/social';
import { useAuthStore, useUserId } from '@/store/auth';
import { useTheme } from '@/theme';
import type { ProfileVisibility, UserPreferencesRow } from '@/types/database';
import { haptics } from '@/utils/haptics';

const VISIBILITY: { value: ProfileVisibility; label: string; emoji: string; hint: string }[] = [
  { value: 'public', label: 'Public', emoji: '🌍', hint: 'Anyone can see your profile' },
  { value: 'followers', label: 'Followers only', emoji: '👥', hint: 'Only people who follow you' },
  { value: 'private', label: 'Private', emoji: '🔒', hint: 'Nobody can browse your profile' },
];

export default function PrivacySettingsScreen() {
  const theme = useTheme();
  const userId = useUserId();
  const profile = useAuthStore((s) => s.profile);
  const setProfile = useAuthStore((s) => s.setProfile);
  const queryClient = useQueryClient();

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
    onSuccess: (data) => {
      queryClient.setQueryData(qk.profile.preferences(userId!), data);
    },
  });

  const setVisibility = useMutation({
    mutationFn: (visibility: ProfileVisibility) => updateProfile(userId!, { visibility }),
    onSuccess: (updated) => setProfile(updated),
  });

  return (
    <Screen scroll padded={false}>
      <ScreenHeader title="Privacy" emoji="🔒" />

      <View style={{ paddingHorizontal: theme.spacing.md, gap: theme.spacing.lg }}>
        <Section title="Who can see your profile" emoji="👀">
          <Card padded={false}>
            {VISIBILITY.map((option) => (
              <SheetOption
                key={option.value}
                label={option.label}
                emoji={option.emoji}
                description={option.hint}
                selected={profile?.visibility === option.value}
                onPress={() => {
                  haptics.select();
                  setVisibility.mutate(option.value);
                }}
              />
            ))}
          </Card>
        </Section>

        <Section title="Activity" emoji="🎛️">
          {prefs.isLoading ? (
            <Skeleton height={120} radius={theme.radius.xl} />
          ) : (
            <Card style={{ gap: 2 }}>
              <View style={{ flexDirection: 'row', alignItems: 'center', gap: 12 }}>
                <View style={{ flex: 1, gap: 2 }}>
                  <Text variant="bodyStrong">🙈 Blind voting by default</Text>
                  <Text variant="caption" tone="tertiary">
                    New requests hide the split until someone has voted
                  </Text>
                </View>
                <Switch
                  value={prefs.data?.blind_voting_default ?? false}
                  onValueChange={(next) => {
                    haptics.select();
                    updatePrefs.mutate({ blind_voting_default: next });
                  }}
                  trackColor={{ false: theme.colors.borderStrong, true: theme.colors.primary }}
                  thumbColor="#FFFFFF"
                  accessibilityLabel="Blind voting by default"
                />
              </View>

              <Divider spacing={10} />

              <View style={{ flexDirection: 'row', alignItems: 'center', gap: 12 }}>
                <View style={{ flex: 1, gap: 2 }}>
                  <Text variant="bodyStrong">📊 Show my spending insights</Text>
                  <Text variant="caption" tone="tertiary">
                    Keeps the insights screen available on your profile
                  </Text>
                </View>
                <Switch
                  value={prefs.data?.show_spending_insights ?? true}
                  onValueChange={(next) => {
                    haptics.select();
                    updatePrefs.mutate({ show_spending_insights: next });
                  }}
                  trackColor={{ false: theme.colors.borderStrong, true: theme.colors.primary }}
                  thumbColor="#FFFFFF"
                  accessibilityLabel="Show spending insights"
                />
              </View>

              <Divider spacing={10} />

              <View style={{ flexDirection: 'row', alignItems: 'center', gap: 12 }}>
                <View style={{ flex: 1, gap: 2 }}>
                  <Text variant="bodyStrong">📳 Haptic feedback</Text>
                  <Text variant="caption" tone="tertiary">
                    Small vibrations when you tap things
                  </Text>
                </View>
                <Switch
                  value={prefs.data?.haptics_enabled ?? true}
                  onValueChange={(next) => {
                    updatePrefs.mutate({ haptics_enabled: next });
                  }}
                  trackColor={{ false: theme.colors.borderStrong, true: theme.colors.primary }}
                  thumbColor="#FFFFFF"
                  accessibilityLabel="Haptic feedback"
                />
              </View>
            </Card>
          )}
        </Section>

        <Section title="People" emoji="🚫">
          <Card padded={false}>
            <SheetOption
              label="Blocked users"
              emoji="🚫"
              description="See and unblock people you have blocked"
              onPress={() => router.push('/settings/blocked')}
            />
          </Card>
        </Section>

        <Banner
          tone="info"
          emoji="🔐"
          title="What WaitWallet knows about you"
          message={
            'Your email (for sign-in), what you post, and what you record about your own ' +
            'decisions. It has no access to any bank, card or payment account, and it does ' +
            'not sell data.'
          }
        />
      </View>
    </Screen>
  );
}
