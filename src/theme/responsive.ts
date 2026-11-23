import { useWindowDimensions } from 'react-native';

import { spacing } from './tokens';

/**
 * Responsive layout.
 *
 * WaitWallet is a phone app that also has to look deliberate on a
 * tablet and in landscape. Letting a feed stretch to 1024pt gives you
 * single-line paragraphs and a vote bar a foot wide — technically
 * responsive, visibly wrong.
 *
 * So content is capped at a comfortable reading measure and centred,
 * which is what the layout actually wants on any screen wider than a
 * large phone.
 */

/** Roughly 60-70 characters of body text at our type scale. */
export const CONTENT_MAX_WIDTH = 620;

/** Above this, treat the screen as a tablet rather than a big phone. */
export const WIDE_BREAKPOINT = 700;

export type ResponsiveLayout = {
  /** Window width, in points. */
  width: number;
  /** True on tablets and landscape phones. */
  isWide: boolean;
  /** True on small phones (SE-class), where padding should tighten. */
  isCompact: boolean;
  /** Horizontal gutter for screen content. */
  gutter: number;
  /**
   * Style for a list or scroll content container: caps the measure and
   * centres it once there is room to spare.
   */
  contentStyle: { maxWidth: number; width: '100%'; alignSelf: 'center' };
  /** Columns for the category grid. */
  categoryColumns: number;
};

export function useResponsiveLayout(): ResponsiveLayout {
  const { width } = useWindowDimensions();

  const isWide = width >= WIDE_BREAKPOINT;
  const isCompact = width < 360;

  return {
    width,
    isWide,
    isCompact,
    gutter: isCompact ? spacing.ms : spacing.md,
    contentStyle: {
      maxWidth: CONTENT_MAX_WIDTH,
      width: '100%',
      alignSelf: 'center',
    },
    // A 4-up grid of tiles gets uncomfortably wide past tablet size.
    categoryColumns: width >= 900 ? 6 : isWide ? 5 : 4,
  };
}
