import React, { forwardRef, useState, type ReactNode } from 'react';
import {
  Pressable,
  StyleSheet,
  TextInput,
  View,
  type StyleProp,
  type TextInputProps,
  type ViewStyle,
} from 'react-native';
import { Eye, EyeOff, type LucideIcon } from 'lucide-react-native';

import { useTheme } from '@/theme';
import { Text } from './Text';

export type FieldProps = {
  label?: string;
  hint?: string;
  error?: string;
  required?: boolean;
  children: ReactNode;
  style?: StyleProp<ViewStyle>;
};

/** Label + hint + error wrapper shared by every form control. */
export function Field({ label, hint, error, required, children, style }: FieldProps) {
  const theme = useTheme();

  return (
    <View style={[{ gap: theme.spacing.xs }, style]}>
      {label ? (
        <View style={styles.labelRow}>
          <Text variant="subhead" tone="secondary">
            {label}
          </Text>
          {required ? (
            <Text variant="subhead" color={theme.colors.danger}>
              {' *'}
            </Text>
          ) : null}
        </View>
      ) : null}

      {children}

      {error ? (
        <Text variant="caption" color={theme.colors.danger}>
          {error}
        </Text>
      ) : hint ? (
        <Text variant="caption" tone="tertiary">
          {hint}
        </Text>
      ) : null}
    </View>
  );
}

export type InputProps = Omit<TextInputProps, 'style'> & {
  label?: string;
  hint?: string;
  error?: string;
  required?: boolean;
  icon?: LucideIcon;
  /** Fixed text shown inside the field, e.g. a currency symbol. */
  prefix?: string;
  suffix?: ReactNode;
  multiline?: boolean;
  /** Shows a live "123 / 500" counter when maxLength is set. */
  showCounter?: boolean;
  containerStyle?: StyleProp<ViewStyle>;
};

/** RN 0.88 exposes the instance type separately from the component type. */
export type TextInputHandle = React.ComponentRef<typeof TextInput>;

export const Input = forwardRef<TextInputHandle, InputProps>(function Input(
  {
    label,
    hint,
    error,
    required,
    icon: Icon,
    prefix,
    suffix,
    multiline,
    showCounter,
    containerStyle,
    secureTextEntry,
    value,
    maxLength,
    onFocus,
    onBlur,
    ...rest
  },
  ref,
) {
  const theme = useTheme();
  const [focused, setFocused] = useState(false);
  const [revealed, setRevealed] = useState(false);

  const isPassword = Boolean(secureTextEntry);
  const borderColor = error
    ? theme.colors.danger
    : focused
      ? theme.colors.primary
      : theme.colors.border;

  return (
    <Field label={label} hint={hint} error={error} required={required} style={containerStyle}>
      <View
        style={[
          styles.inputShell,
          {
            backgroundColor: theme.colors.surface,
            borderColor,
            borderRadius: theme.radius.md,
            borderWidth: focused || error ? 1.5 : 1,
            minHeight: multiline ? 108 : 50,
            alignItems: multiline ? 'flex-start' : 'center',
            paddingVertical: multiline ? theme.spacing.ms : 0,
          },
        ]}
      >
        {Icon ? (
          <Icon
            size={18}
            color={focused ? theme.colors.primary : theme.colors.textTertiary}
            strokeWidth={2}
          />
        ) : null}

        {prefix ? (
          <Text variant="bodyStrong" tone="secondary">
            {prefix}
          </Text>
        ) : null}

        <TextInput
          ref={ref}
          value={value}
          maxLength={maxLength}
          multiline={multiline}
          secureTextEntry={isPassword && !revealed}
          placeholderTextColor={theme.colors.textTertiary}
          selectionColor={theme.colors.primary}
          onFocus={(e) => {
            setFocused(true);
            onFocus?.(e);
          }}
          onBlur={(e) => {
            setFocused(false);
            onBlur?.(e);
          }}
          style={[
            theme.text('body'),
            styles.input,
            multiline ? { textAlignVertical: 'top', height: '100%' } : null,
          ]}
          {...rest}
        />

        {isPassword ? (
          <Pressable
            accessibilityRole="button"
            accessibilityLabel={revealed ? 'Hide password' : 'Show password'}
            hitSlop={theme.hitSlop}
            onPress={() => setRevealed((v) => !v)}
          >
            {revealed ? (
              <EyeOff size={18} color={theme.colors.textTertiary} />
            ) : (
              <Eye size={18} color={theme.colors.textTertiary} />
            )}
          </Pressable>
        ) : null}

        {suffix}
      </View>

      {showCounter && maxLength ? (
        <Text variant="caption" tone="tertiary" align="right">
          {(value ?? '').length} / {maxLength}
        </Text>
      ) : null}
    </Field>
  );
});

/** A tappable row that opens a picker, styled to match Input. */
export function SelectField({
  label,
  value,
  placeholder,
  emoji,
  error,
  required,
  hint,
  onPress,
}: {
  label?: string;
  value?: string | null;
  placeholder: string;
  emoji?: string;
  error?: string;
  required?: boolean;
  hint?: string;
  onPress: () => void;
}) {
  const theme = useTheme();

  return (
    <Field label={label} error={error} hint={hint} required={required}>
      <Pressable
        accessibilityRole="button"
        accessibilityLabel={`${label ?? placeholder}. ${value ?? 'Not set'}`}
        onPress={onPress}
        style={({ pressed }) => [
          styles.inputShell,
          {
            minHeight: 50,
            alignItems: 'center',
            backgroundColor: pressed ? theme.colors.surfaceMuted : theme.colors.surface,
            borderColor: error ? theme.colors.danger : theme.colors.border,
            borderRadius: theme.radius.md,
            borderWidth: error ? 1.5 : 1,
          },
        ]}
      >
        {emoji ? <Text style={{ fontSize: 16 }}>{emoji}</Text> : null}
        <Text
          variant="body"
          tone={value ? 'default' : 'tertiary'}
          style={styles.input}
          numberOfLines={1}
        >
          {value || placeholder}
        </Text>
      </Pressable>
    </Field>
  );
}

const styles = StyleSheet.create({
  labelRow: { flexDirection: 'row', alignItems: 'center' },
  inputShell: {
    flexDirection: 'row',
    gap: 10,
    paddingHorizontal: 14,
  },
  input: {
    flex: 1,
    paddingVertical: 0,
  },
});
