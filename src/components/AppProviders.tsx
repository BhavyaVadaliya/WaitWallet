import React, { useEffect, type ReactNode } from 'react';
import { SafeAreaProvider } from 'react-native-safe-area-context';
import { GestureHandlerRootView } from 'react-native-gesture-handler';
import { QueryClientProvider } from '@tanstack/react-query';
import { StatusBar } from 'expo-status-bar';

import { queryClient } from '@/lib/query-client';
import { startAuthAutoRefresh } from '@/lib/supabase';
import { ThemeProvider, useTheme } from '@/theme';
import { useAuthStore } from '@/store/auth';
import { setHapticsEnabled } from '@/utils/haptics';

/** Keeps the OS status bar legible against the current theme. */
function ThemedStatusBar() {
  const { isDark } = useTheme();
  return <StatusBar style={isDark ? 'light' : 'dark'} />;
}

function AuthBootstrap({ children }: { children: ReactNode }) {
  const bootstrap = useAuthStore((s) => s.bootstrap);

  useEffect(() => {
    let unsubscribe: (() => void) | undefined;
    let cancelled = false;

    bootstrap().then((cleanup) => {
      if (cancelled) cleanup();
      else unsubscribe = cleanup;
    });

    const stopRefresh = startAuthAutoRefresh();

    return () => {
      cancelled = true;
      unsubscribe?.();
      stopRefresh();
    };
  }, [bootstrap]);

  return <>{children}</>;
}

/** Mirrors the user's haptics preference into the haptics helper. */
function PreferenceSync() {
  const profile = useAuthStore((s) => s.profile);

  useEffect(() => {
    if (!profile) return;
    setHapticsEnabled(true);
  }, [profile]);

  return null;
}

export function AppProviders({ children }: { children: ReactNode }) {
  return (
    <GestureHandlerRootView style={{ flex: 1 }}>
      <SafeAreaProvider>
        <QueryClientProvider client={queryClient}>
          <ThemeProvider>
            <ThemedStatusBar />
            <AuthBootstrap>
              <PreferenceSync />
              {children}
            </AuthBootstrap>
          </ThemeProvider>
        </QueryClientProvider>
      </SafeAreaProvider>
    </GestureHandlerRootView>
  );
}
