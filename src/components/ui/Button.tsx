import React, { useMemo } from 'react';
import {
  ActivityIndicator,
  Pressable,
  StyleSheet,
  View,
  type PressableProps,
  type StyleProp,
  type ViewStyle,
} from 'react-native';
import type { LucideIcon } from 'lucide-react-native';

import { MIN_TOUCH_SIZE, useTheme } from '@/theme';
import { haptics } from '@/utils/haptics';
import { Text } from './Text';

export type ButtonVariant =
  | 'primary'
  | 'secondary'
  | 'ghost'
  | 'danger'
  | 'outline'
  | 'buy'
  | 'wait';
export type ButtonSize = 'sm' | 'md' | 'lg';

export type ButtonProps = Omit<PressableProps, 'style' | 'children'> & {
  label: string;
  variant?: ButtonVariant;
  size?: ButtonSize;
  loading?: boolean;
  icon?: LucideIcon;
  iconPosition?: 'left' | 'right';
  /** Emoji shown before the label. Kept separate from `icon` on purpose. */
  emoji?: string;
  fullWidth?: boolean;
  style?: StyleProp<ViewStyle>;
  /** Set false for destructive buttons where a buzz would be unwelcome. */
  hapticFeedback?: boolean;
};

export function Button({
  label,
  variant = 'primary',
  size = 'md',
  loading = false,
  icon: Icon,
  iconPosition = 'left',
  emoji,
  fullWidth,
  style,
  disabled,
  hapticFeedback = true,
  onPress,
  ...rest
}: ButtonProps) {
  const theme = useTheme();
  const isDisabled = Boolean(disabled) || loading;

  const sizing = {
    sm: { height: 38, paddingHorizontal: theme.spacing.ms, radius: theme.radius.sm, icon: 16 },
    md: { height: 48, paddingHorizontal: theme.spacing.md, radius: theme.radius.md, icon: 18 },
    lg: { height: 56, paddingHorizontal: theme.spacing.lg, radius: theme.radius.lg, icon: 20 },
  }[size];

  const palette = useMemo(() => {
    switch (variant) {
      case 'primary':
        return {
          bg: theme.colors.primary,
          pressedBg: theme.colors.primaryPressed,
          fg: theme.colors.textOnPrimary,
          border: 'transparent',
        };
      case 'secondary':
        return {
          bg: theme.colors.primarySoft,
          pressedBg: theme.colors.primaryBorder,
          fg: theme.isDark ? theme.colors.primary : theme.colors.primaryPressed,
          border: 'transparent',
        };
      case 'outline':
        return {
          bg: 'transparent',
          pressedBg: theme.colors.surfaceMuted,
          fg: theme.colors.text,
          border: theme.colors.borderStrong,
        };
      case 'buy':
        return {
          bg: theme.colors.buy,
          pressedBg: theme.colors.primaryPressed,
          fg: '#FFFFFF',
          border: 'transparent',
        };
      case 'wait':
        return {
          bg: theme.colors.wait,
          pressedBg: '#E11D48',
          fg: '#FFFFFF',
          border: 'transparent',
        };
      case 'danger':
        return {
          bg: theme.colors.danger,
          pressedBg: theme.colors.danger,
          fg: '#FFFFFF',
          border: 'transparent',
        };
      case 'ghost':
      default:
        return {
          bg: 'transparent',
          pressedBg: theme.colors.surfaceMuted,
          fg: theme.colors.primary,
          border: 'transparent',
        };
    }
  }, [variant, theme]);

  return (
    <Pressable
      accessibilityRole="button"
      accessibilityState={{ disabled: isDisabled, busy: loading }}
      accessibilityLabel={label}
      disabled={isDisabled}
      onPress={(event) => {
        if (hapticFeedback) haptics.tap();
        onPress?.(event);
      }}
      style={({ pressed }) => [
        styles.base,
        {
          height: sizing.height,
          minHeight: MIN_TOUCH_SIZE,
          paddingHorizontal: sizing.paddingHorizontal,
          borderRadius: sizing.radius,
          backgroundColor: pressed && !isDisabled ? palette.pressedBg : palette.bg,
          borderColor: palette.border,
          borderWidth: variant === 'outline' ? 1 : 0,
          opacity: isDisabled ? 0.5 : 1,
          alignSelf: fullWidth ? 'stretch' : 'auto',
          width: fullWidth ? '100%' : undefined,
        },
        variant === 'primary' && !isDisabled ? theme.shadow(1) : null,
        style,
      ]}
      {...rest}
    >
      {loading ? (
        <ActivityIndicator color={palette.fg} size="small" />
      ) : (
        <View style={styles.content}>
          {emoji ? <Text style={styles.emoji}>{emoji}</Text> : null}
          {Icon && iconPosition === 'left' ? (
            <Icon size={sizing.icon} color={palette.fg} strokeWidth={2.2} />
          ) : null}
          <Text variant="button" color={palette.fg} numberOfLines={1}>
            {label}
          </Text>
          {Icon && iconPosition === 'right' ? (
            <Icon size={sizing.icon} color={palette.fg} strokeWidth={2.2} />
          ) : null}
        </View>
      )}
    </Pressable>
  );
}

export type IconButtonProps = Omit<PressableProps, 'style' | 'children'> & {
  icon: LucideIcon;
  /** Required: an icon alone is meaningless to a screen reader. */
  accessibilityLabel: string;
  size?: number;
  variant?: 'plain' | 'filled' | 'soft';
  color?: string;
  badgeCount?: number;
  style?: StyleProp<ViewStyle>;
};

export function IconButton({
  icon: Icon,
  accessibilityLabel,
  size = 22,
  variant = 'plain',
  color,
  badgeCount,
  style,
  onPress,
  disabled,
  ...rest
}: IconButtonProps) {
  const theme = useTheme();

  const background =
    variant === 'filled'
      ? theme.colors.primary
      : variant === 'soft'
        ? theme.colors.surfaceMuted
        : 'transparent';

  const tint = color ?? (variant === 'filled' ? theme.colors.textOnPrimary : theme.colors.text);

  const showBadge = typeof badgeCount === 'number' && badgeCount > 0;

  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={
        showBadge ? `${accessibilityLabel}, ${badgeCount} unread` : accessibilityLabel
      }
      hitSlop={theme.hitSlop}
      disabled={disabled}
      onPress={(event) => {
        haptics.tap();
        onPress?.(event);
      }}
      style={({ pressed }) => [
        styles.iconButton,
        {
          width: MIN_TOUCH_SIZE,
          height: MIN_TOUCH_SIZE,
          borderRadius: theme.radius.md,
          backgroundColor: pressed ? theme.colors.surfaceMuted : background,
          opacity: disabled ? 0.4 : 1,
        },
        style,
      ]}
      {...rest}
    >
      <Icon size={size} color={tint} strokeWidth={2} />
      {showBadge ? (
        <View
          style={[
            styles.badge,
            { backgroundColor: theme.colors.danger, borderColor: theme.colors.surface },
          ]}
        >
          <Text variant="caption" color="#FFFFFF" style={styles.badgeText}>
            {badgeCount > 99 ? '99+' : badgeCount}
          </Text>
        </View>
      ) : null}
    </Pressable>
  );
}

const styles = StyleSheet.create({
  base: {
    alignItems: 'center',
    justifyContent: 'center',
    flexDirection: 'row',
  },
  content: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
  },
  emoji: {
    fontSize: 16,
  },
  iconButton: {
    alignItems: 'center',
    justifyContent: 'center',
  },
  badge: {
    position: 'absolute',
    top: 4,
    right: 2,
    minWidth: 18,
    height: 18,
    paddingHorizontal: 4,
    borderRadius: 9,
    borderWidth: 2,
    alignItems: 'center',
    justifyContent: 'center',
  },
  badgeText: {
    fontSize: 10,
    lineHeight: 13,
  },
});
