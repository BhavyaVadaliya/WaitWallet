import React, { type ReactNode } from 'react';
import {
  KeyboardAvoidingView,
  Platform,
  ScrollView,
  StyleSheet,
  View,
  type StyleProp,
  type ViewStyle,
} from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { ChevronLeft } from 'lucide-react-native';
import { router } from 'expo-router';

import { useResponsiveLayout, useTheme } from '@/theme';
import { IconButton } from './Button';
import { Text } from './Text';

export type ScreenProps = {
  children: ReactNode;
  /** Wraps content in a ScrollView. Turn off for FlatList screens. */
  scroll?: boolean;
  padded?: boolean;
  /** Adds bottom padding clear of the tab bar. */
  tabBarAware?: boolean;
  keyboardAvoiding?: boolean;
  background?: string;
  contentContainerStyle?: StyleProp<ViewStyle>;
  style?: StyleProp<ViewStyle>;
  refreshControl?: React.ReactElement;
  testID?: string;
};

/**
 * Screen chrome: safe-area insets, background colour and optional
 * scrolling. Using this everywhere is what keeps 40+ screens visually
 * consistent without each one re-deriving its own padding.
 */
export function Screen({
  children,
  scroll = false,
  padded = true,
  tabBarAware = false,
  keyboardAvoiding = false,
  background,
  contentContainerStyle,
  style,
  refreshControl,
  testID,
}: ScreenProps) {
  const theme = useTheme();
  const layout = useResponsiveLayout();
  const insets = useSafeAreaInsets();

  const bottomPadding = tabBarAware ? 96 + insets.bottom : theme.spacing.lg + insets.bottom;

  const body = scroll ? (
    <ScrollView
      testID={testID}
      style={[{ flex: 1 }, style]}
      contentContainerStyle={[
        padded ? { paddingHorizontal: layout.gutter } : null,
        // Cap the measure so a tablet does not get full-bleed text.
        layout.contentStyle,
        { paddingBottom: bottomPadding },
        contentContainerStyle,
      ]}
      keyboardShouldPersistTaps="handled"
      showsVerticalScrollIndicator={false}
      refreshControl={refreshControl}
    >
      {children}
    </ScrollView>
  ) : (
    <View
      testID={testID}
      style={[
        {
          flex: 1,
          width: '100%',
          maxWidth: layout.contentStyle.maxWidth,
          alignSelf: 'center',
        },
        padded ? { paddingHorizontal: layout.gutter } : null,
        style,
      ]}
    >
      {children}
    </View>
  );

  const content = keyboardAvoiding ? (
    <KeyboardAvoidingView
      style={{ flex: 1 }}
      behavior={Platform.OS === 'ios' ? 'padding' : undefined}
      keyboardVerticalOffset={Platform.OS === 'ios' ? 8 : 0}
    >
      {body}
    </KeyboardAvoidingView>
  ) : (
    body
  );

  return (
    <View style={{ flex: 1, backgroundColor: background ?? theme.colors.background }}>
      {content}
    </View>
  );
}

/**
 * In-screen header used on pushed routes. The native Stack header is
 * disabled app-wide so the title, back button and actions can follow
 * the brand type scale.
 */
export function ScreenHeader({
  title,
  subtitle,
  emoji,
  showBack = true,
  onBack,
  right,
  large = false,
}: {
  title: string;
  subtitle?: string;
  emoji?: string;
  showBack?: boolean;
  onBack?: () => void;
  right?: ReactNode;
  large?: boolean;
}) {
  const theme = useTheme();
  const insets = useSafeAreaInsets();

  return (
    <View
      style={[
        styles.header,
        {
          paddingTop: insets.top + theme.spacing.sm,
          paddingBottom: theme.spacing.ms,
          paddingHorizontal: theme.spacing.md,
          backgroundColor: theme.colors.background,
        },
      ]}
    >
      <View style={styles.headerRow}>
        {showBack ? (
          <IconButton
            icon={ChevronLeft}
            accessibilityLabel="Go back"
            onPress={onBack ?? (() => (router.canGoBack() ? router.back() : router.replace('/')))}
            style={{ marginLeft: -10 }}
          />
        ) : null}

        <View style={{ flex: 1 }}>
          <Text variant={large ? 'title2' : 'title3'} numberOfLines={1}>
            {emoji ? `${emoji}  ` : ''}
            {title}
          </Text>
          {subtitle ? (
            <Text variant="subhead" tone="secondary" numberOfLines={1}>
              {subtitle}
            </Text>
          ) : null}
        </View>

        {right}
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  header: { width: '100%' },
  headerRow: { flexDirection: 'row', alignItems: 'center', gap: 8 },
});
