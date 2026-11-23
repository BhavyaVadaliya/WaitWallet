import React from 'react';
import { ActivityIndicator, StyleSheet, View } from 'react-native';
import { Redirect } from 'expo-router';

import { useAuthStore } from '@/store/auth';
import { Text, WaitWalletLogo } from '@/components/ui';
import { useTheme } from '@/theme';

/**
 * Splash / entry route.
 *
 * Holds the branded screen while the stored session is restored, then
 * hands off. AuthGate also redirects, but returning a <Redirect> here
 * means the very first navigation is correct rather than a replace
 * after mount.
 */
export default function SplashRoute() {
  const theme = useTheme();
  const status = useAuthStore((s) => s.status);
  const initialised = useAuthStore((s) => s.initialised);
  const profile = useAuthStore((s) => s.profile);
  const recoveryMode = useAuthStore((s) => s.recoveryMode);

  if (initialised) {
    // A password-reset link signs the user in; send them to set a new
    // password rather than into the app.
    if (recoveryMode) {
      return <Redirect href="/(auth)/reset-password" />;
    }

    if (status === 'signedIn') {
      if (profile && !profile.onboarding_done) {
        return <Redirect href="/(auth)/onboarding" />;
      }
      return <Redirect href="/(tabs)" />;
    }
    return <Redirect href="/(auth)/welcome" />;
  }

  return (
    <View style={[styles.root, { backgroundColor: theme.colors.background }]}>
      <View style={styles.centerBox}>
        <WaitWalletLogo size={84} />
        <Text variant="title1" align="center" style={styles.title}>
          WaitWallet
        </Text>
        <Text variant="callout" align="center" style={styles.tagline}>
          Think twice. Buy once. 💚
        </Text>
      </View>
      <ActivityIndicator color={theme.colors.primary} style={{ marginTop: 28 }} />
    </View>
  );
}

const styles = StyleSheet.create({
  root: {
    flex: 1,
    alignItems: 'center',
    justifyContent: 'center',
  },
  centerBox: {
    alignItems: 'center',
    gap: 12,
  },
  title: {
    fontSize: 28,
    fontFamily: 'Manrope_800ExtraBold',
    letterSpacing: -0.5,
  },
  tagline: {
    fontSize: 15,
    fontFamily: 'Manrope_600SemiBold',
  },
});
