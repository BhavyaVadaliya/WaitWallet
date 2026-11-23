import React from 'react';
import { Pressable, ScrollView, StyleSheet, View } from 'react-native';

import { useResponsiveLayout, useTheme } from '@/theme';
import { haptics } from '@/utils/haptics';
import { Text } from './Text';

export type SegmentOption<T extends string> = {
  value: T;
  label: string;
  emoji?: string;
};

export function SegmentedControl<T extends string>({
  options,
  value,
  onChange,
  scrollable = false,
  variant = 'segmented',
  accessibilityLabel,
}: {
  options: readonly SegmentOption<T>[];
  value: T;
  onChange: (next: T) => void;
  /** Use when there are more than three options. */
  scrollable?: boolean;
  variant?: 'segmented' | 'pills';
  accessibilityLabel?: string;
}) {
  const theme = useTheme();
  const layout = useResponsiveLayout();

  const isPill = variant === 'pills' || scrollable;

  const segments = options.map((option) => {
    const selected = option.value === value;
    return (
      <Pressable
        key={option.value}
        accessibilityRole="tab"
        accessibilityState={{ selected }}
        accessibilityLabel={option.label}
        onPress={() => {
          if (!selected) {
            haptics.select();
            onChange(option.value);
          }
        }}
        style={[
          styles.segment,
          isPill ? styles.pillSegment : { flex: 1 },
          {
            paddingHorizontal: isPill ? 14 : layout.isCompact ? 6 : 12,
            borderRadius: isPill ? 999 : theme.radius.sm,
            backgroundColor: isPill
              ? selected
                ? theme.colors.primary
                : theme.colors.surface
              : selected
                ? theme.colors.surface
                : 'transparent',
            borderColor: isPill
              ? selected
                ? theme.colors.primary
                : theme.colors.border
              : 'transparent',
            borderWidth: isPill ? 1 : 0,
          },
          selected ? theme.shadow(1) : null,
        ]}
      >
        <Text
          variant="subhead"
          numberOfLines={1}
          style={isPill && selected ? { fontWeight: '700' } : undefined}
          color={
            isPill
              ? selected
                ? '#FFFFFF'
                : theme.colors.textSecondary
              : selected
                ? theme.colors.text
                : theme.colors.textSecondary
          }
        >
          {option.emoji ? `${option.emoji} ` : ''}
          {option.label}
        </Text>
      </Pressable>
    );
  });

  const containerStyle = [
    styles.container,
    {
      backgroundColor: isPill ? 'transparent' : theme.colors.surfaceMuted,
      borderRadius: isPill ? 0 : theme.radius.md,
      gap: isPill ? 8 : 4,
      padding: isPill ? 0 : 4,
    },
  ];

  if (scrollable) {
    return (
      <ScrollView
        horizontal
        showsHorizontalScrollIndicator={false}
        accessibilityLabel={accessibilityLabel}
        contentContainerStyle={[containerStyle, { paddingHorizontal: 2 }]}
      >
        {segments}
      </ScrollView>
    );
  }

  return (
    <View accessibilityLabel={accessibilityLabel} style={containerStyle}>
      {segments}
    </View>
  );
}

const styles = StyleSheet.create({
  container: {
    flexDirection: 'row',
  },
  segment: {
    height: 38,
    alignItems: 'center',
    justifyContent: 'center',
  },
  pillSegment: {
    minWidth: 80,
    height: 38,
  },
});
