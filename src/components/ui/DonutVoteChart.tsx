import React from 'react';
import { StyleSheet, View } from 'react-native';
import Svg, { Circle, G } from 'react-native-svg';
import { Users } from 'lucide-react-native';

import { Text } from '@/components/ui/Text';
import { useTheme } from '@/theme';

export type DonutVoteChartProps = {
  buy: number;
  wait: number;
  size?: number;
  strokeWidth?: number;
};

export function DonutVoteChart({ buy, wait, size = 180, strokeWidth = 18 }: DonutVoteChartProps) {
  const theme = useTheme();

  const total = buy + wait;
  const radius = (size - strokeWidth) / 2;
  const circumference = 2 * Math.PI * radius;

  const buyPercent = total > 0 ? Math.round((buy / total) * 100) : 50;
  const waitPercent = total > 0 ? 100 - buyPercent : 50;

  // SVG dash arrays:
  // If total == 0, show half-half or muted
  const buyLength = (buyPercent / 100) * circumference;

  return (
    <View style={styles.container}>
      <View style={{ width: size, height: size, alignItems: 'center', justifyContent: 'center' }}>
        <Svg width={size} height={size} viewBox={`0 0 ${size} ${size}`}>
          <G rotation="-90" origin={`${size / 2}, ${size / 2}`}>
            {/* Background / WAIT ring */}
            <Circle
              cx={size / 2}
              cy={size / 2}
              r={radius}
              stroke={theme.colors.wait}
              strokeWidth={strokeWidth}
              fill="transparent"
            />
            {/* BUY arc on top */}
            <Circle
              cx={size / 2}
              cy={size / 2}
              r={radius}
              stroke={theme.colors.buy}
              strokeWidth={strokeWidth}
              strokeDasharray={`${buyLength} ${circumference}`}
              strokeDashoffset={0}
              strokeLinecap="round"
              fill="transparent"
            />
          </G>
        </Svg>

        {/* Center Icon / Summary */}
        <View style={styles.centerContent}>
          <View style={[styles.centerCircle, { backgroundColor: theme.colors.surfaceMuted }]}>
            <Users size={28} color={theme.colors.primary} />
          </View>
          <Text variant="caption" tone="tertiary" style={{ marginTop: 2 }}>
            {total} {total === 1 ? 'vote' : 'votes'}
          </Text>
        </View>
      </View>

      {/* Percentage Indicators */}
      <View style={styles.legendRow}>
        <View style={styles.legendItem}>
          <View style={[styles.dot, { backgroundColor: theme.colors.wait }]} />
          <Text variant="title2" color={theme.colors.wait} style={{ fontWeight: '700' }}>
            {waitPercent}%
          </Text>
          <Text variant="caption" tone="secondary" style={{ fontWeight: '600' }}>
            WAIT
          </Text>
        </View>

        <View style={[styles.legendDivider, { backgroundColor: theme.colors.border }]} />

        <View style={styles.legendItem}>
          <View style={[styles.dot, { backgroundColor: theme.colors.buy }]} />
          <Text variant="title2" color={theme.colors.buy} style={{ fontWeight: '700' }}>
            {buyPercent}%
          </Text>
          <Text variant="caption" tone="secondary" style={{ fontWeight: '600' }}>
            BUY
          </Text>
        </View>
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  container: {
    alignItems: 'center',
    gap: 16,
    paddingVertical: 12,
  },
  centerContent: {
    position: 'absolute',
    alignItems: 'center',
    justifyContent: 'center',
  },
  centerCircle: {
    width: 48,
    height: 48,
    borderRadius: 24,
    alignItems: 'center',
    justifyContent: 'center',
  },
  legendRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-around',
    width: '100%',
    paddingHorizontal: 24,
  },
  legendItem: {
    alignItems: 'center',
    gap: 2,
  },
  dot: {
    width: 8,
    height: 8,
    borderRadius: 4,
    marginBottom: 2,
  },
  legendDivider: {
    width: 1,
    height: 36,
  },
});
