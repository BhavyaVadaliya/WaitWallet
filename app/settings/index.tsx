import React, { useState } from 'react';
import { Alert, StyleSheet, View } from 'react-native';
import { router } from 'expo-router';
import Constants from 'expo-constants';
import { useMutation } from '@tanstack/react-query';

import {
  Banner,
  Button,
  Card,
  Input,
  Screen,
  ScreenHeader,
  Section,
  Sheet,
  SheetOption,
  Text,
} from '@/components/ui';
import { appConfig, isPushAvailable } from '@/constants/config';
import { deleteOwnAccount } from '@/services/social';
import { useAuthStore } from '@/store/auth';
import { useTheme, type ThemePreference } from '@/theme';
import { describeError } from '@/utils/errors';

const THEME_OPTIONS: { value: ThemePreference; label: string; emoji: string }[] = [
  { value: 'system', label: 'Match my device', emoji: '📱' },
  { value: 'light', label: 'Light', emoji: '☀️' },
  { value: 'dark', label: 'Dark', emoji: '🌙' },
];

export default function SettingsScreen() {
  const theme = useTheme();
  const profile = useAuthStore((s) => s.profile);
  const signOut = useAuthStore((s) => s.signOut);

  const [themeSheet, setThemeSheet] = useState(false);
  const [deleteSheet, setDeleteSheet] = useState(false);
  const [confirmText, setConfirmText] = useState('');

  const version = Constants.expoConfig?.version ?? '1.0.0';

  const destroy = useMutation({
    mutationFn: deleteOwnAccount,
    onSuccess: async () => {
      await signOut();
      router.replace('/(auth)/welcome');
    },
    onError: (error) => Alert.alert('That did not work', describeError(error)),
  });

  const confirmSignOut = () => {
    Alert.alert('Sign out?', 'You will need your password to get back in.', [
      { text: 'Stay signed in', style: 'cancel' },
      {
        text: 'Sign out',
        style: 'destructive',
        onPress: () => {
          void signOut().then(() => router.replace('/(auth)/welcome'));
        },
      },
    ]);
  };

  const rows: { emoji: string; label: string; hint: string; href: string }[] = [
    {
      emoji: '🔔',
      label: 'Notifications',
      hint: 'Choose what you are told about',
      href: '/settings/notifications',
    },
    {
      emoji: '🔒',
      label: 'Privacy',
      hint: 'Who can see your profile and activity',
      href: '/settings/privacy',
    },
    {
      emoji: '🌍',
      label: 'Language and region',
      hint: 'Language, currency and formats',
      href: '/settings/language',
    },
    {
      emoji: '🚫',
      label: 'Blocked users',
      hint: 'People you have blocked',
      href: '/settings/blocked',
    },
    {
      emoji: '💬',
      label: 'Help and support',
      hint: 'Answers, and how to reach us',
      href: '/settings/help',
    },
  ];

  const currentTheme = THEME_OPTIONS.find((option) => option.value === theme.preference);

  return (
    <Screen scroll padded={false}>
      <ScreenHeader title="Settings" emoji="⚙️" />

      <View style={{ paddingHorizontal: theme.spacing.md, gap: theme.spacing.lg }}>
        {/* ---- Account ---- */}
        <Section title="Account" emoji="👤">
          <Card padded={false}>
            <SheetOption
              label={profile?.display_name || profile?.username || 'Your profile'}
              description={profile ? `@${profile.username}` : undefined}
              emoji="✏️"
              onPress={() => router.push('/profile/edit')}
            />
          </Card>
        </Section>

        {/* ---- Appearance ---- */}
        <Section title="Appearance" emoji="🎨">
          <Card padded={false}>
            <SheetOption
              label="Theme"
              description={currentTheme?.label}
              emoji={currentTheme?.emoji}
              onPress={() => setThemeSheet(true)}
            />
          </Card>
        </Section>

        {/* ---- Everything else ---- */}
        <Section title="Preferences" emoji="🎛️">
          <Card padded={false}>
            {rows.map((row) => (
              <SheetOption
                key={row.href}
                label={row.label}
                description={row.hint}
                emoji={row.emoji}
                onPress={() => router.push(row.href as never)}
              />
            ))}
          </Card>
        </Section>

        {!isPushAvailable ? (
          <Banner
            tone="info"
            emoji="ℹ️"
            title="Push notifications are not configured"
            message="In-app notifications work normally. To add push, set EXPO_PUBLIC_EAS_PROJECT_ID and use a development build."
          />
        ) : null}

        {/* ---- Danger zone ---- */}
        <Section title="Danger zone" emoji="⚠️">
          <View style={{ gap: theme.spacing.sm }}>
            <Button label="Sign out" variant="outline" fullWidth onPress={confirmSignOut} />
            <Button
              label="Delete my account"
              variant="danger"
              fullWidth
              hapticFeedback={false}
              onPress={() => {
                setConfirmText('');
                setDeleteSheet(true);
              }}
            />
          </View>
        </Section>

        <View style={styles.footer}>
          <Text variant="caption" tone="tertiary" align="center">
            {appConfig.name} {version} · {appConfig.tagline} {appConfig.taglineEmoji}
          </Text>
          <Text variant="caption" tone="tertiary" align="center">
            WaitWallet is a decision-making app. It is not a wallet, a bank, or a financial adviser,
            and it never has access to your money.
          </Text>
        </View>
      </View>

      {/* ---- Theme picker ---- */}
      <Sheet visible={themeSheet} onClose={() => setThemeSheet(false)} title="Theme" emoji="🎨">
        {THEME_OPTIONS.map((option) => (
          <SheetOption
            key={option.value}
            label={option.label}
            emoji={option.emoji}
            selected={theme.preference === option.value}
            onPress={() => {
              theme.setPreference(option.value);
              setThemeSheet(false);
            }}
          />
        ))}
      </Sheet>

      {/* ---- Account deletion ---- */}
      <Sheet
        visible={deleteSheet}
        onClose={() => setDeleteSheet(false)}
        title="Delete your account"
        emoji="⚠️"
        subtitle="This cannot be undone."
      >
        <View style={{ gap: theme.spacing.md }}>
          <Banner
            tone="danger"
            emoji="🗑️"
            title="Everything goes"
            message="Your profile, requests, votes, comments, groups you own, saved items and game scores are permanently deleted. We cannot recover them."
          />

          <Input
            label="Type DELETE to confirm"
            placeholder="DELETE"
            autoCapitalize="characters"
            autoCorrect={false}
            value={confirmText}
            onChangeText={setConfirmText}
          />

          <Button
            label="Permanently delete my account"
            variant="danger"
            size="lg"
            fullWidth
            hapticFeedback={false}
            disabled={confirmText.trim().toUpperCase() !== 'DELETE'}
            loading={destroy.isPending}
            onPress={() => destroy.mutate()}
          />

          <Button
            label="Keep my account"
            variant="ghost"
            fullWidth
            onPress={() => setDeleteSheet(false)}
          />
        </View>
      </Sheet>
    </Screen>
  );
}

const styles = StyleSheet.create({
  footer: { gap: 6, paddingTop: 8 },
});
