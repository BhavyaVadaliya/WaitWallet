import React, {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useState,
  type ReactNode,
} from 'react';
import { useColorScheme, type TextStyle } from 'react-native';
import AsyncStorage from '@react-native-async-storage/async-storage';

import { darkColors, lightColors, type ColorTokens } from './palette';
import {
  fontFamily,
  hitSlop,
  makeShadow,
  motion,
  radius,
  spacing,
  typeScale,
  type FontWeightKey,
  type TypeVariant,
} from './tokens';

export type ThemePreference = 'system' | 'light' | 'dark';
export type ResolvedScheme = 'light' | 'dark';

const STORAGE_KEY = 'waitwallet.theme-preference';

export type Theme = {
  scheme: ResolvedScheme;
  isDark: boolean;
  colors: ColorTokens;
  spacing: typeof spacing;
  radius: typeof radius;
  motion: typeof motion;
  hitSlop: typeof hitSlop;
  /** Resolve a named text role into a concrete style object. */
  text: (variant: TypeVariant, color?: string) => TextStyle;
  font: (weight: FontWeightKey) => Pick<TextStyle, 'fontFamily'>;
  shadow: (level: 0 | 1 | 2 | 3) => ReturnType<typeof makeShadow>;
};

type ThemeContextValue = Theme & {
  preference: ThemePreference;
  setPreference: (next: ThemePreference) => void;
  /** False until the stored preference has been read back from disk. */
  ready: boolean;
};

const ThemeContext = createContext<ThemeContextValue | null>(null);

function buildTheme(scheme: ResolvedScheme): Theme {
  const colors = scheme === 'dark' ? darkColors : lightColors;

  return {
    scheme,
    isDark: scheme === 'dark',
    colors,
    spacing,
    radius,
    motion,
    hitSlop,
    font: (weight) => ({ fontFamily: fontFamily[weight] }),
    text: (variant, color) => {
      const entry = typeScale[variant];
      return {
        fontSize: entry.fontSize,
        lineHeight: entry.lineHeight,
        letterSpacing: entry.letterSpacing,
        fontFamily: fontFamily[entry.weight],
        color: color ?? colors.text,
      };
    },
    shadow: (level) => makeShadow(level, colors.shadow),
  };
}

export function ThemeProvider({
  children,
  /** Lets tests and Storybook-style previews pin a scheme. */
  forcedScheme,
}: {
  children: ReactNode;
  forcedScheme?: ResolvedScheme;
}) {
  const systemScheme = useColorScheme();
  const [preference, setPreferenceState] = useState<ThemePreference>('light');
  const [ready, setReady] = useState(false);

  useEffect(() => {
    let cancelled = false;

    AsyncStorage.getItem(STORAGE_KEY)
      .then((stored) => {
        if (cancelled) return;
        if (stored === 'light' || stored === 'dark' || stored === 'system') {
          setPreferenceState(stored);
        }
      })
      .catch(() => {
        // A theme preference is not worth failing startup over.
      })
      .finally(() => {
        if (!cancelled) setReady(true);
      });

    return () => {
      cancelled = true;
    };
  }, []);

  const setPreference = useCallback((next: ThemePreference) => {
    setPreferenceState(next);
    AsyncStorage.setItem(STORAGE_KEY, next).catch(() => {});
  }, []);

  const scheme: ResolvedScheme =
    forcedScheme ??
    (preference === 'system' ? (systemScheme === 'dark' ? 'dark' : 'light') : preference);

  const value = useMemo<ThemeContextValue>(
    () => ({ ...buildTheme(scheme), preference, setPreference, ready }),
    [scheme, preference, setPreference, ready],
  );

  return <ThemeContext.Provider value={value}>{children}</ThemeContext.Provider>;
}

export function useTheme(): ThemeContextValue {
  const ctx = useContext(ThemeContext);
  if (!ctx) {
    throw new Error('useTheme must be used inside a <ThemeProvider>.');
  }
  return ctx;
}

/**
 * Build StyleSheet-shaped styles that depend on the theme, memoised per
 * scheme so switching themes re-renders but typing does not.
 */
export function useThemedStyles<T>(factory: (theme: Theme) => T): T {
  const theme = useTheme();
  return useMemo(() => factory(theme), [theme, factory]);
}

export { darkColors, lightColors, type ColorTokens } from './palette';
export * from './tokens';
export * from './responsive';
