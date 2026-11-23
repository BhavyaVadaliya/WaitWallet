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
  accessibilityLabel,
}: {
  options: readonly SegmentOption<T>[];
  value: T;
  onChange: (next: T) => void;
  /** Use when there are more than three options. */
  scrollable?: boolean;
  accessibilityLabel?: string;
}) {
  const theme = useTheme();
  const layout = useResponsiveLayout();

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
          // On a small phone the default padding pushes labels like
          // "Everyone" into an ellipsis. Tightening it buys the ~8pt
          // needed to fit, which reads better than truncation.
          { paddingHorizontal: layout.isCompact ? 6 : 12 },
          scrollable ? styles.segmentScrollable : { flex: 1 },
          {
            backgroundColor: selected ? theme.colors.surface : 'transparent',
            borderRadius: theme.radius.sm,
          },
          selected ? theme.shadow(1) : null,
        ]}
      >
        <Text
          variant="subhead"
          numberOfLines={1}
          color={selected ? theme.colors.text : theme.colors.textSecondary}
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
      backgroundColor: theme.colors.surfaceMuted,
      borderRadius: theme.radius.md,
    },
  ];

  if (scrollable) {
    return (
      <ScrollView
        horizontal
        showsHorizontalScrollIndicator={false}
        accessibilityLabel={accessibilityLabel}
        contentContainerStyle={containerStyle}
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
    padding: 4,
    gap: 4,
  },
  segment: {
    height: 38,
    alignItems: 'center',
    justifyContent: 'center',
  },
  segmentScrollable: {
    minWidth: 86,
  },
});
