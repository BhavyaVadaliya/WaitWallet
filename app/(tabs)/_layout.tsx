import React from 'react';
import { Platform, StyleSheet, View } from 'react-native';
import { Tabs } from 'expo-router';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { Compass, Home, Plus, User, Users } from 'lucide-react-native';

import { useNotificationsRealtime } from '@/features/notifications/useNotificationsRealtime';
import { useUserId } from '@/store/auth';
import { useTheme } from '@/theme';

/**
 * Five tabs, with Create raised in the middle.
 *
 * The centre button is drawn as a custom icon rather than a floating
 * overlay so it stays inside the tab bar's own hit testing - a floating
 * view over the bar is a common source of dead taps near its edges.
 */
export default function TabsLayout() {
  const theme = useTheme();
  const insets = useSafeAreaInsets();

  // Mounted here rather than on the home screen so the unread badge
  // stays live whichever tab the user is on.
  useNotificationsRealtime(useUserId());

  const barHeight = 60 + insets.bottom;

  return (
    <Tabs
      screenOptions={{
        headerShown: false,
        tabBarActiveTintColor: theme.colors.primary,
        tabBarInactiveTintColor: theme.colors.tabInactive,
        tabBarStyle: {
          height: barHeight,
          paddingBottom: insets.bottom,
          paddingTop: 8,
          backgroundColor: theme.colors.tabBar,
          borderTopColor: theme.colors.tabBarBorder,
          borderTopWidth: StyleSheet.hairlineWidth,
          // The default elevation shadow fights the card shadows.
          elevation: 0,
        },
        tabBarLabelStyle: {
          fontFamily: 'Manrope_600SemiBold',
          fontSize: 11,
        },
        tabBarHideOnKeyboard: Platform.OS === 'android',
      }}
    >
      <Tabs.Screen
        name="index"
        options={{
          title: 'Home',
          tabBarIcon: ({ color, size }) => <Home size={size} color={color} strokeWidth={2.1} />,
        }}
      />

      <Tabs.Screen
        name="explore"
        options={{
          title: 'Explore',
          tabBarIcon: ({ color, size }) => <Compass size={size} color={color} strokeWidth={2.1} />,
        }}
      />

      <Tabs.Screen
        name="create"
        options={{
          title: 'Ask',
          tabBarLabel: () => null,
          tabBarIcon: () => (
            <View
              style={[
                styles.createButton,
                { backgroundColor: theme.colors.primary },
                theme.shadow(2),
              ]}
            >
              <Plus size={26} color={theme.colors.textOnPrimary} strokeWidth={2.6} />
            </View>
          ),
          tabBarAccessibilityLabel: 'Ask the community about a purchase',
        }}
      />

      <Tabs.Screen
        name="groups"
        options={{
          title: 'Groups',
          tabBarIcon: ({ color, size }) => <Users size={size} color={color} strokeWidth={2.1} />,
        }}
      />

      <Tabs.Screen
        name="profile"
        options={{
          title: 'Profile',
          tabBarIcon: ({ color, size }) => <User size={size} color={color} strokeWidth={2.1} />,
        }}
      />
    </Tabs>
  );
}

const styles = StyleSheet.create({
  createButton: {
    width: 52,
    height: 52,
    borderRadius: 26,
    alignItems: 'center',
    justifyContent: 'center',
    marginTop: -20,
  },
});
