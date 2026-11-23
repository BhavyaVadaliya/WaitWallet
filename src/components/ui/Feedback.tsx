import React, { useEffect, type ReactNode } from 'react';
import { ActivityIndicator, StyleSheet, View, type StyleProp, type ViewStyle } from 'react-native';
import Animated, {
  Easing,
  useAnimatedStyle,
  useSharedValue,
  withRepeat,
  withTiming,
} from 'react-native-reanimated';
import type { LucideIcon } from 'lucide-react-native';

import { useTheme } from '@/theme';
import { Button } from './Button';
import { Card } from './Surface';
import { Text } from './Text';

/**
 * Skeleton placeholder with a gentle pulse. Used instead of spinners
 * wherever we know the shape of what is loading, which makes the feed
 * feel substantially faster than a blank screen with a spinner.
 */
export function Skeleton({
  width,
  height = 14,
  radius,
  style,
}: {
  width?: number | `${number}%`;
  height?: number;
  radius?: number;
  style?: StyleProp<ViewStyle>;
}) {
  const theme = useTheme();
  const opacity = useSharedValue(0.5);

  useEffect(() => {
    opacity.value = withRepeat(
      withTiming(1, { duration: 820, easing: Easing.inOut(Easing.ease) }),
      -1,
      true,
    );
  }, [opacity]);

  const animatedStyle = useAnimatedStyle(() => ({ opacity: opacity.value }));

  return (
    <Animated.View
      accessibilityElementsHidden
      importantForAccessibility="no-hide-descendants"
      style={[
        {
          width: width ?? '100%',
          height,
          borderRadius: radius ?? theme.radius.sm,
          backgroundColor: theme.colors.surfaceMuted,
        },
        animatedStyle,
        style,
      ]}
    />
  );
}

/** The shape of one feed card, used while the first page loads. */
export function RequestCardSkeleton() {
  const theme = useTheme();
  return (
    <Card>
      <View style={{ gap: theme.spacing.ms }}>
        <View style={styles.row}>
          <Skeleton width={40} height={40} radius={20} />
          <View style={{ flex: 1, gap: 6 }}>
            <Skeleton width="45%" height={12} />
            <Skeleton width="30%" height={10} />
          </View>
        </View>
        <Skeleton height={168} radius={theme.radius.lg} />
        <Skeleton width="80%" height={16} />
        <Skeleton width="55%" height={12} />
        <Skeleton height={10} radius={5} />
      </View>
    </Card>
  );
}

export function LoadingState({ label = 'Loading…' }: { label?: string }) {
  const theme = useTheme();
  return (
    <View style={[styles.centered, { padding: theme.spacing.xl, gap: theme.spacing.ms }]}>
      <ActivityIndicator color={theme.colors.primary} />
      <Text variant="subhead" tone="secondary">
        {label}
      </Text>
    </View>
  );
}

export type EmptyStateProps = {
  emoji?: string;
  icon?: LucideIcon;
  title: string;
  message?: string;
  actionLabel?: string;
  onAction?: () => void;
  secondaryActionLabel?: string;
  onSecondaryAction?: () => void;
  compact?: boolean;
  children?: ReactNode;
};

/**
 * Friendly empty state. Every list in the app uses one of these rather
 * than rendering nothing, so a new account never sees a blank screen.
 */
export function EmptyState({
  emoji = '🌱',
  icon: Icon,
  title,
  message,
  actionLabel,
  onAction,
  secondaryActionLabel,
  onSecondaryAction,
  compact,
  children,
}: EmptyStateProps) {
  const theme = useTheme();

  return (
    <View
      style={[
        styles.centered,
        {
          paddingVertical: compact ? theme.spacing.lg : theme.spacing.xxl,
          paddingHorizontal: theme.spacing.lg,
          gap: theme.spacing.sm,
        },
      ]}
    >
      {Icon ? (
        <View
          style={{
            width: 64,
            height: 64,
            borderRadius: 32,
            backgroundColor: theme.colors.primarySoft,
            alignItems: 'center',
            justifyContent: 'center',
            marginBottom: theme.spacing.xs,
          }}
        >
          <Icon size={28} color={theme.colors.primary} strokeWidth={2} />
        </View>
      ) : (
        <Text style={{ fontSize: compact ? 36 : 48, lineHeight: compact ? 44 : 58 }}>{emoji}</Text>
      )}

      <Text variant={compact ? 'headline' : 'title3'} align="center">
        {title}
      </Text>

      {message ? (
        <Text variant="callout" tone="secondary" align="center" style={{ maxWidth: 320 }}>
          {message}
        </Text>
      ) : null}

      {children}

      {actionLabel && onAction ? (
        <Button label={actionLabel} onPress={onAction} style={{ marginTop: theme.spacing.sm }} />
      ) : null}

      {secondaryActionLabel && onSecondaryAction ? (
        <Button variant="ghost" label={secondaryActionLabel} onPress={onSecondaryAction} />
      ) : null}
    </View>
  );
}

/**
 * Error state. Always offers a retry, and shows the real message when we
 * have one worth showing - a user who can read "no connection" is far
 * better served than one who sees "something went wrong".
 */
export function ErrorState({
  title = 'That did not work',
  message,
  onRetry,
  compact,
}: {
  title?: string;
  message?: string;
  onRetry?: () => void;
  compact?: boolean;
}) {
  const theme = useTheme();

  return (
    <View
      style={[
        styles.centered,
        {
          paddingVertical: compact ? theme.spacing.lg : theme.spacing.xl,
          paddingHorizontal: theme.spacing.lg,
          gap: theme.spacing.sm,
        },
      ]}
    >
      <Text style={{ fontSize: compact ? 32 : 44, lineHeight: compact ? 40 : 54 }}>😕</Text>
      <Text variant="headline" align="center">
        {title}
      </Text>
      {message ? (
        <Text variant="callout" tone="secondary" align="center" style={{ maxWidth: 320 }}>
          {message}
        </Text>
      ) : null}
      {onRetry ? (
        <Button
          variant="secondary"
          label="Try again"
          onPress={onRetry}
          style={{ marginTop: theme.spacing.xs }}
        />
      ) : null}
    </View>
  );
}

/** Inline banner for non-blocking warnings, e.g. "push not configured". */
export function Banner({
  tone = 'info',
  emoji,
  title,
  message,
  action,
}: {
  tone?: 'info' | 'warning' | 'danger' | 'success';
  emoji?: string;
  title: string;
  message?: string;
  action?: ReactNode;
}) {
  const theme = useTheme();

  const map = {
    info: { bg: theme.colors.infoSoft, fg: theme.colors.info },
    warning: { bg: theme.colors.warningSoft, fg: theme.colors.warning },
    danger: { bg: theme.colors.dangerSoft, fg: theme.colors.danger },
    success: { bg: theme.colors.primarySoft, fg: theme.colors.primary },
  }[tone];

  return (
    <View
      style={{
        backgroundColor: map.bg,
        borderRadius: theme.radius.lg,
        padding: theme.spacing.ms,
        flexDirection: 'row',
        gap: theme.spacing.sm,
        alignItems: 'flex-start',
      }}
    >
      {emoji ? <Text style={{ fontSize: 18 }}>{emoji}</Text> : null}
      <View style={{ flex: 1, gap: 2 }}>
        <Text variant="bodyStrong" color={theme.isDark ? theme.colors.text : map.fg}>
          {title}
        </Text>
        {message ? (
          <Text variant="subhead" tone="secondary">
            {message}
          </Text>
        ) : null}
        {action}
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  centered: { alignItems: 'center', justifyContent: 'center' },
  row: { flexDirection: 'row', alignItems: 'center', gap: 12 },
});
