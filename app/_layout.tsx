import React, { useEffect, useRef } from 'react';
import { View } from 'react-native';
import { Stack } from 'expo-router';
import * as SplashScreen from 'expo-splash-screen';
import {
  Manrope_400Regular,
  Manrope_500Medium,
  Manrope_600SemiBold,
  Manrope_700Bold,
  Manrope_800ExtraBold,
  useFonts,
} from '@expo-google-fonts/manrope';

import { AppProviders } from '@/components/AppProviders';
import { AuthGate } from '@/components/AuthGate';

// Keep the native splash up until fonts and the stored session are
// ready, so the first frame the user sees is already branded.
void SplashScreen.preventAutoHideAsync().catch(() => {});

export default function RootLayout() {
  const [fontsLoaded, fontError] = useFonts({
    Manrope_400Regular,
    Manrope_500Medium,
    Manrope_600SemiBold,
    Manrope_700Bold,
    Manrope_800ExtraBold,
  });

  // A font that fails to load must not hold the app hostage; the type
  // scale falls back to the platform face.
  const ready = fontsLoaded || Boolean(fontError);

  // A ref rather than state: hiding the splash is a side effect on an
  // external system, and nothing in the tree needs to re-render for it.
  const splashHidden = useRef(false);

  useEffect(() => {
    if (!ready || splashHidden.current) return;
    splashHidden.current = true;
    void SplashScreen.hideAsync().catch(() => {});
  }, [ready]);

  if (!ready) {
    return <View style={{ flex: 1, backgroundColor: '#F7F8FC' }} />;
  }

  return (
    <AppProviders>
      <AuthGate>
        <Stack
          screenOptions={{
            // Headers are rendered in-screen with ScreenHeader so they
            // follow the brand type scale rather than the platform's.
            headerShown: false,
            animation: 'slide_from_right',
            contentStyle: { backgroundColor: 'transparent' },
          }}
        >
          <Stack.Screen name="index" />
          <Stack.Screen name="(auth)" />
          <Stack.Screen name="(tabs)" />
          <Stack.Screen
            name="report"
            options={{ presentation: 'modal', animation: 'slide_from_bottom' }}
          />
          <Stack.Screen
            name="advisor"
            options={{ presentation: 'modal', animation: 'slide_from_bottom' }}
          />
        </Stack>
      </AuthGate>
    </AppProviders>
  );
}
