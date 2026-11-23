import React, { useEffect, type ReactNode } from 'react';
import { ActivityIndicator, View } from 'react-native';
import { useRouter, useSegments } from 'expo-router';

import { isBackendConfigured } from '@/constants/config';
import { useAuthStore } from '@/store/auth';
import { useTheme } from '@/theme';
import { SetupRequired } from './SetupRequired';

/**
 * Routes the user to the right half of the app.
 *
 * This is the single place that decides "signed in or not". Individual
 * screens never check auth and redirect themselves, which is what stops
 * the flicker of a protected screen mounting before it bounces.
 */
export function AuthGate({ children }: { children: ReactNode }) {
  const theme = useTheme();
  const router = useRouter();
  const segments = useSegments();

  const status = useAuthStore((s) => s.status);
  const initialised = useAuthStore((s) => s.initialised);
  const profile = useAuthStore((s) => s.profile);
  const recoveryMode = useAuthStore((s) => s.recoveryMode);
  const consumePendingRedirect = useAuthStore((s) => s.consumePendingRedirect);

  useEffect(() => {
    if (!initialised || !isBackendConfigured) return;

    const group = segments[0];
    const inAuthGroup = group === '(auth)';

    /**
     * A password-reset link signs the user in. Without this branch that
     * is indistinguishable from a normal sign-in, so the rule below
     * would send them to the feed and they could never set a new
     * password. Pin them to the reset screen until recovery ends.
     */
    if (recoveryMode) {
      // useSegments() is typed as a literal tuple, so widen it rather
      // than indexing a position TypeScript cannot prove exists.
      const onResetScreen = (segments as readonly string[]).includes('reset-password');
      if (!onResetScreen) {
        router.replace('/(auth)/reset-password');
      }
      return;
    }

    if (status === 'signedOut' && !inAuthGroup) {
      router.replace('/(auth)/welcome');
      return;
    }

    if (status === 'signedIn' && inAuthGroup) {
      // A brand-new account goes through onboarding once.
      if (profile && !profile.onboarding_done) {
        // Leave any pending redirect intact: onboarding comes first,
        // and the redirect fires once that finishes.
        router.replace('/(auth)/onboarding');
        return;
      }

      const next = consumePendingRedirect();
      router.replace((next ?? '/(tabs)') as never);
    }
  }, [status, initialised, segments, router, profile, recoveryMode, consumePendingRedirect]);

  if (!isBackendConfigured) {
    return <SetupRequired />;
  }

  if (!initialised) {
    return (
      <View
        style={{
          flex: 1,
          alignItems: 'center',
          justifyContent: 'center',
          backgroundColor: theme.colors.background,
        }}
      >
        <ActivityIndicator color={theme.colors.primary} size="large" />
      </View>
    );
  }

  return <>{children}</>;
}
