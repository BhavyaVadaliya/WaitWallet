import { Platform, type TextStyle, type ViewStyle } from 'react-native';

/**
 * Spacing scale, in points. The product brief calls for consistent
 * 16-24pt rhythm, so `md` (16) and `lg` (24) are the two values most
 * layouts should reach for.
 */
export const spacing = {
  none: 0,
  xxs: 2,
  xs: 4,
  sm: 8,
  ms: 12,
  md: 16,
  lg: 24,
  xl: 32,
  xxl: 40,
  xxxl: 56,
} as const;

/** Card radii sit in the 18-24 band that defines the brand's softness. */
export const radius = {
  none: 0,
  xs: 6,
  sm: 10,
  md: 14,
  lg: 18,
  xl: 22,
  xxl: 28,
  pill: 999,
} as const;

/**
 * Manrope is the brand face. It is loaded at runtime from
 * @expo-google-fonts if present; otherwise the platform default is used,
 * which is why every weight also names a fallback.
 */
export const fontFamily = {
  regular: 'Manrope_400Regular',
  medium: 'Manrope_500Medium',
  semibold: 'Manrope_600SemiBold',
  bold: 'Manrope_700Bold',
  extrabold: 'Manrope_800ExtraBold',
} as const;

export type FontWeightKey = keyof typeof fontFamily;

export const fontSize = {
  xs: 11,
  sm: 13,
  base: 15,
  md: 16,
  lg: 18,
  xl: 21,
  xxl: 26,
  xxxl: 32,
  display: 40,
} as const;

type TypeScaleEntry = Pick<TextStyle, 'fontSize' | 'lineHeight' | 'letterSpacing'> & {
  weight: FontWeightKey;
};

/**
 * Named text roles. Components take a `variant` rather than raw sizes so
 * the hierarchy stays consistent across 40+ screens.
 */
export const typeScale = {
  display: { fontSize: fontSize.display, lineHeight: 46, letterSpacing: -0.8, weight: 'extrabold' },
  title1: { fontSize: fontSize.xxxl, lineHeight: 38, letterSpacing: -0.6, weight: 'bold' },
  title2: { fontSize: fontSize.xxl, lineHeight: 32, letterSpacing: -0.4, weight: 'bold' },
  title3: { fontSize: fontSize.xl, lineHeight: 27, letterSpacing: -0.2, weight: 'bold' },
  headline: { fontSize: fontSize.lg, lineHeight: 24, letterSpacing: -0.1, weight: 'semibold' },
  body: { fontSize: fontSize.md, lineHeight: 23, letterSpacing: 0, weight: 'regular' },
  bodyStrong: { fontSize: fontSize.md, lineHeight: 23, letterSpacing: 0, weight: 'semibold' },
  callout: { fontSize: fontSize.base, lineHeight: 21, letterSpacing: 0, weight: 'regular' },
  subhead: { fontSize: fontSize.sm, lineHeight: 19, letterSpacing: 0.1, weight: 'medium' },
  caption: { fontSize: fontSize.xs, lineHeight: 15, letterSpacing: 0.2, weight: 'medium' },
  button: { fontSize: fontSize.md, lineHeight: 20, letterSpacing: 0.1, weight: 'bold' },
} as const satisfies Record<string, TypeScaleEntry>;

export type TypeVariant = keyof typeof typeScale;

/**
 * Elevation. iOS uses layered shadows, Android uses the native elevation
 * value; passing both and letting each platform ignore the other keeps
 * call sites free of Platform checks.
 */
export const makeShadow = (level: 0 | 1 | 2 | 3, shadowColor: string): ViewStyle => {
  if (level === 0) return {};

  const config = {
    1: { opacity: 0.04, radius: 8, offset: 2, elevation: 2 },
    2: { opacity: 0.07, radius: 14, offset: 5, elevation: 4 },
    3: { opacity: 0.11, radius: 22, offset: 8, elevation: 8 },
  }[level];

  return Platform.select<ViewStyle>({
    ios: {
      shadowColor,
      shadowOpacity: config.opacity,
      shadowRadius: config.radius,
      shadowOffset: { width: 0, height: config.offset },
    },
    android: { elevation: config.elevation, shadowColor },
    default: {
      // react-native-web understands boxShadow.
      boxShadow: `0 ${config.offset}px ${config.radius}px rgba(32, 36, 58, ${config.opacity})`,
    } as ViewStyle,
  }) as ViewStyle;
};

/** Shared animation timings, so transitions feel like one product. */
export const motion = {
  fast: 140,
  base: 220,
  slow: 360,
  spring: { damping: 18, stiffness: 180, mass: 0.9 },
} as const;

/** Minimum touch target. Anything interactive must meet this. */
export const hitSlop = { top: 8, bottom: 8, left: 8, right: 8 } as const;
export const MIN_TOUCH_SIZE = 44;
