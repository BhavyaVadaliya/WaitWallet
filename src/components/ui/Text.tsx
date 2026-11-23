import React from 'react';
import { Text as RNText, type TextProps as RNTextProps, type TextStyle } from 'react-native';

import { useTheme, type TypeVariant } from '@/theme';

export type AppTextProps = RNTextProps & {
  variant?: TypeVariant;
  /** A colour token name, or any explicit colour string. */
  tone?: 'default' | 'secondary' | 'tertiary' | 'primary' | 'danger' | 'onPrimary' | 'onDark';
  color?: string;
  align?: TextStyle['textAlign'];
  /** Convenience for the common "make this one line and ellipsise" case. */
  single?: boolean;
};

/**
 * Every piece of text in the app goes through here, so the type scale
 * and colour tokens are applied consistently and dark mode needs no
 * per-screen work.
 */
export function Text({
  variant = 'body',
  tone = 'default',
  color,
  align,
  single,
  style,
  children,
  ...rest
}: AppTextProps) {
  const theme = useTheme();

  const toneColor =
    color ??
    {
      default: theme.colors.text,
      secondary: theme.colors.textSecondary,
      tertiary: theme.colors.textTertiary,
      primary: theme.colors.primary,
      danger: theme.colors.danger,
      onPrimary: theme.colors.textOnPrimary,
      onDark: theme.colors.textOnDark,
    }[tone];

  return (
    <RNText
      style={[theme.text(variant, toneColor), align ? { textAlign: align } : null, style]}
      numberOfLines={single ? 1 : rest.numberOfLines}
      ellipsizeMode={single ? 'tail' : rest.ellipsizeMode}
      {...rest}
    >
      {children}
    </RNText>
  );
}
