import React, { type ReactNode } from 'react';
import { Pressable, StyleSheet, View, type StyleProp, type ViewStyle } from 'react-native';

import { useTheme } from '@/theme';
import { haptics } from '@/utils/haptics';
import { Text } from './Text';

export type CardProps = {
  children: ReactNode;
  /** 0 flat, 1 resting, 2 raised. Cards in lists stay at 1. */
  elevation?: 0 | 1 | 2 | 3;
  padded?: boolean;
  onPress?: () => void;
  accessibilityLabel?: string;
  style?: StyleProp<ViewStyle>;
};

export function Card({
  children,
  elevation = 1,
  padded = true,
  onPress,
  accessibilityLabel,
  style,
}: CardProps) {
  const theme = useTheme();

  const base: ViewStyle = {
    backgroundColor: theme.colors.surface,
    borderRadius: theme.radius.xl,
    borderWidth: StyleSheet.hairlineWidth,
    borderColor: theme.colors.border,
    padding: padded ? theme.spacing.md : 0,
    overflow: 'hidden',
  };

  if (!onPress) {
    return <View style={[base, theme.shadow(elevation), style]}>{children}</View>;
  }

  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={accessibilityLabel}
      onPress={() => {
        haptics.tap();
        onPress();
      }}
      style={({ pressed }) => [
        base,
        theme.shadow(elevation),
        pressed
          ? { backgroundColor: theme.colors.surfaceElevated, transform: [{ scale: 0.995 }] }
          : null,
        style,
      ]}
    >
      {children}
    </Pressable>
  );
}

export function Divider({ spacing = 0 }: { spacing?: number }) {
  const theme = useTheme();
  return (
    <View
      style={{
        height: StyleSheet.hairlineWidth,
        backgroundColor: theme.colors.divider,
        marginVertical: spacing,
      }}
    />
  );
}

export type BadgeTone =
  | 'neutral'
  | 'buy'
  | 'wait'
  | 'primary'
  | 'danger'
  | 'info'
  | 'warning'
  | 'success';

export function Badge({
  label,
  emoji,
  tone = 'neutral',
  size = 'md',
}: {
  label: string;
  emoji?: string;
  tone?: BadgeTone;
  size?: 'sm' | 'md';
}) {
  const theme = useTheme();

  const tones: Record<BadgeTone, { bg: string; fg: string }> = {
    neutral: { bg: theme.colors.surfaceMuted, fg: theme.colors.textSecondary },
    buy: { bg: theme.colors.buySoft, fg: theme.colors.buy },
    wait: { bg: theme.colors.waitSoft, fg: theme.colors.wait },
    primary: { bg: theme.colors.primarySoft, fg: theme.colors.primary },
    danger: { bg: theme.colors.dangerSoft, fg: theme.colors.danger },
    info: { bg: theme.colors.infoSoft, fg: theme.colors.info },
    warning: { bg: theme.colors.warningSoft, fg: theme.colors.warning },
    success: { bg: theme.colors.successSoft, fg: theme.colors.success },
  };

  const { bg, fg } = tones[tone];

  return (
    <View
      style={[
        styles.badge,
        {
          backgroundColor: bg,
          borderRadius: theme.radius.pill,
          paddingHorizontal: size === 'sm' ? 8 : 10,
          paddingVertical: size === 'sm' ? 3 : 5,
        },
      ]}
    >
      {emoji ? <Text style={styles.badgeEmoji}>{emoji}</Text> : null}
      <Text variant="caption" color={fg} numberOfLines={1}>
        {label}
      </Text>
    </View>
  );
}

export function Chip({
  label,
  emoji,
  selected = false,
  onPress,
  accessibilityLabel,
}: {
  label: string;
  emoji?: string;
  selected?: boolean;
  onPress?: () => void;
  accessibilityLabel?: string;
}) {
  const theme = useTheme();

  return (
    <Pressable
      accessibilityRole="button"
      accessibilityState={{ selected }}
      accessibilityLabel={accessibilityLabel ?? label}
      onPress={() => {
        haptics.select();
        onPress?.();
      }}
      style={({ pressed }) => [
        styles.chip,
        {
          borderRadius: theme.radius.pill,
          backgroundColor: selected
            ? theme.colors.primarySoft
            : pressed
              ? theme.colors.surfaceMuted
              : theme.colors.surface,
          borderColor: selected ? theme.colors.primary : theme.colors.border,
          borderWidth: 1,
          paddingHorizontal: theme.spacing.ms,
          height: 36,
        },
      ]}
    >
      {emoji ? <Text style={styles.chipEmoji}>{emoji}</Text> : null}
      <Text
        variant={selected ? 'bodyStrong' : 'subhead'}
        color={selected ? theme.colors.primary : theme.colors.textSecondary}
        numberOfLines={1}
      >
        {label}
      </Text>
    </Pressable>
  );
}

/** A labelled block used to group form fields and detail rows. */
export function Section({
  title,
  emoji,
  subtitle,
  action,
  children,
  style,
}: {
  title?: string;
  emoji?: string;
  subtitle?: string;
  action?: ReactNode;
  children: ReactNode;
  style?: StyleProp<ViewStyle>;
}) {
  const theme = useTheme();

  return (
    <View style={[{ gap: theme.spacing.ms }, style]}>
      {title ? (
        <View style={styles.sectionHeader}>
          <View style={styles.sectionTitleWrap}>
            <Text variant="headline">
              {emoji ? `${emoji}  ` : ''}
              {title}
            </Text>
            {subtitle ? (
              <Text variant="subhead" tone="secondary">
                {subtitle}
              </Text>
            ) : null}
          </View>
          {action}
        </View>
      ) : null}
      {children}
    </View>
  );
}

const styles = StyleSheet.create({
  badge: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 4,
    alignSelf: 'flex-start',
  },
  badgeEmoji: { fontSize: 11 },
  chip: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    height: 38,
    borderWidth: 1,
  },
  chipEmoji: { fontSize: 14 },
  sectionHeader: {
    flexDirection: 'row',
    alignItems: 'flex-start',
    justifyContent: 'space-between',
    gap: 12,
  },
  sectionTitleWrap: { flex: 1, gap: 2 },
});
