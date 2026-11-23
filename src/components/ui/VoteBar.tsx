import React, { useEffect } from 'react';
import { StyleSheet, View } from 'react-native';
import Animated, { useAnimatedStyle, useSharedValue, withTiming } from 'react-native-reanimated';

import { motion, useTheme } from '@/theme';
import { formatCount, plural, voteSplit } from '@/utils/format';
import { Text } from './Text';

export type VoteBarProps = {
  buy: number;
  wait: number;
  /**
   * Blind voting: the split is withheld until the viewer has voted.
   * The bar still renders, so the layout does not jump when it reveals.
   */
  hidden?: boolean;
  /** Shown instead of percentages while hidden. */
  hiddenLabel?: string;
  compact?: boolean;
  showLegend?: boolean;
};

/**
 * The signature visualisation of the app: one bar, BUY on the left in
 * brand green, WAIT on the right in amber.
 */
export function VoteBar({
  buy,
  wait,
  hidden = false,
  hiddenLabel = 'Vote to see the results',
  compact = false,
  showLegend = true,
}: VoteBarProps) {
  const theme = useTheme();
  const { buyPct, waitPct, total } = voteSplit(buy, wait);

  const progress = useSharedValue(0);

  useEffect(() => {
    progress.value = withTiming(hidden || total === 0 ? 50 : buyPct, {
      duration: motion.base,
    });
  }, [buyPct, hidden, total, progress]);

  const buyStyle = useAnimatedStyle(() => ({ width: `${progress.value}%` }));

  const height = compact ? 8 : 12;
  const empty = total === 0;

  return (
    <View style={{ gap: compact ? 6 : 8 }}>
      {showLegend && !compact ? (
        <View style={styles.legend}>
          <Text variant="subhead" color={theme.colors.buy}>
            👍 {hidden || empty ? 'Buy' : `Buy ${buyPct}%`}
          </Text>
          <Text variant="caption" tone="tertiary">
            {empty ? 'No votes yet' : `${formatCount(total)} ${plural(total, 'vote')}`}
          </Text>
          <Text variant="subhead" color={theme.colors.wait}>
            {hidden || empty ? 'Wait' : `Wait ${waitPct}%`} ⏳
          </Text>
        </View>
      ) : null}

      <View
        // `accessible` is what promotes this View to a single
        // accessibility element; without it the role is ignored by
        // screen readers and by role-based queries.
        accessible
        accessibilityRole="progressbar"
        accessibilityLabel={
          empty
            ? 'No votes yet'
            : hidden
              ? hiddenLabel
              : `${buyPct} percent buy, ${waitPct} percent wait, ${total} total votes`
        }
        style={{
          height,
          borderRadius: height / 2,
          backgroundColor: empty ? theme.colors.surfaceMuted : theme.colors.wait,
          overflow: 'hidden',
          flexDirection: 'row',
        }}
      >
        {!empty ? (
          <>
            <Animated.View
              style={[
                buyStyle,
                {
                  backgroundColor: hidden ? theme.colors.surfaceMuted : theme.colors.buy,
                  height: '100%',
                },
              ]}
            />
            <View
              style={{
                flex: 1,
                backgroundColor: hidden ? theme.colors.surfaceMuted : theme.colors.wait,
                height: '100%',
              }}
            />
          </>
        ) : null}
      </View>

      {hidden && !empty ? (
        <Text variant="caption" tone="tertiary" align="center">
          🙈 {hiddenLabel}
        </Text>
      ) : null}

      {compact && !hidden && !empty ? (
        <View style={styles.legend}>
          <Text variant="caption" color={theme.colors.buy}>
            👍 {buyPct}%
          </Text>
          <Text variant="caption" tone="tertiary">
            {formatCount(total)} {plural(total, 'vote')}
          </Text>
          <Text variant="caption" color={theme.colors.wait}>
            {waitPct}% ⏳
          </Text>
        </View>
      ) : null}
    </View>
  );
}

const styles = StyleSheet.create({
  legend: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
  },
});
