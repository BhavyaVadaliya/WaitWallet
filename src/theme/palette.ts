/**
 * WaitWallet brand palette · Option 28: Cloud Mist, Iris & Coral
 *
 * Background: Cloud Mist (#F5F7FF), Pure White (#FFFFFF), Secondary Surface (#EEF2FF)
 * Primary: Vibrant Iris (#6366F1), Iris Dark (#4F46E5), Iris Light (#E0E7FF)
 * Secondary: Soft Coral (#F43F5E), Coral Light (#FFF1F2)
 * Text: Deep Indigo (#1E1B4B), Secondary (#64748B), Muted (#94A3B8)
 * Borders: Border (#E2E8F0), Light Border (#EEF2FF)
 * Status: Success (#10B981), Warning (#F59E0B), Error (#EF4444)
 * Action Rules: BUY = Vibrant Iris (#6366F1), WAIT = Soft Coral (#F43F5E)
 */

export const brand = {
  primary: '#6366F1',
  primaryDark: '#4F46E5',
  primaryLight: '#E0E7FF',
  secondarySurface: '#EEF2FF',

  coral: '#F43F5E',
  coralLight: '#FFF1F2',

  dark: '#1E1B4B',
  emerald: '#10B981',

  background: '#F5F7FF',
  screen: '#FFFFFF',
  secondaryBackground: '#EEF2FF',
  white: '#FFFFFF',

  text: '#1E1B4B',
  textSecondary: '#64748B',
  textMuted: '#94A3B8',

  border: '#E2E8F0',
  borderLight: '#EEF2FF',
  divider: '#EEF2FF',
  danger: '#EF4444',
  warning: '#F59E0B',
  success: '#10B981',
} as const;

/** Supporting tints for subtle badges, highlights and chips */
export const support = {
  irisSoft: '#EEF2FF',
  irisDeep: '#4F46E5',
  coralSoft: '#FFF1F2',
  coralDeep: '#E11D48',
  emeraldSoft: '#ECFDF5',
  emeraldDeep: '#059669',
  amberSoft: '#FFFBEB',
  slateSoft: '#F1F5F9',
} as const;

export type ColorTokens = {
  /** Page background, behind everything. */
  background: string;
  /** Raised surface: cards, sheets, inputs. */
  surface: string;
  /** A surface one step above `surface` (nested cards, pressed states). */
  surfaceElevated: string;
  /** Subtle fill for chips, skeletons, inactive segments. */
  surfaceMuted: string;

  text: string;
  textSecondary: string;
  textTertiary: string;
  /** Text that sits on top of `primary`. */
  textOnPrimary: string;
  textOnDark: string;

  primary: string;
  primaryPressed: string;
  primarySoft: string;
  primaryBorder: string;

  /** The "BUY" side of every vote visualisation (Vibrant Iris #6366F1). */
  buy: string;
  buySoft: string;
  /** The "WAIT" side of every vote visualisation (Soft Coral #F43F5E). */
  wait: string;
  waitSoft: string;

  /** Successful / completed actions (Emerald #10B981) */
  success: string;
  successSoft: string;

  danger: string;
  dangerSoft: string;
  warning: string;
  warningSoft: string;
  info: string;
  infoSoft: string;

  border: string;
  borderStrong: string;
  borderLight: string;
  divider: string;

  /** Scrim behind modals. */
  overlay: string;
  shadow: string;

  tabBar: string;
  tabBarBorder: string;
  tabInactive: string;
};

export const lightColors: ColorTokens = {
  background: '#F5F7FF',
  surface: '#FFFFFF',
  surfaceElevated: '#FFFFFF',
  surfaceMuted: '#EEF2FF',

  text: '#1E1B4B',
  textSecondary: '#64748B',
  textTertiary: '#94A3B8',
  textOnPrimary: '#FFFFFF',
  textOnDark: '#FFFFFF',

  primary: '#6366F1',
  primaryPressed: '#4F46E5',
  primarySoft: '#EEF2FF',
  primaryBorder: '#E0E7FF',

  buy: '#6366F1',
  buySoft: '#EEF2FF',
  wait: '#F43F5E',
  waitSoft: '#FFF1F2',

  success: '#10B981',
  successSoft: '#ECFDF5',

  danger: '#EF4444',
  dangerSoft: '#FEF2F2',
  warning: '#F59E0B',
  warningSoft: '#FFFBEB',
  info: '#6366F1',
  infoSoft: '#EEF2FF',

  border: '#E2E8F0',
  borderStrong: '#CBD5E1',
  borderLight: '#EEF2FF',
  divider: '#EEF2FF',

  overlay: 'rgba(30, 27, 75, 0.45)',
  shadow: '#1E1B4B',

  tabBar: '#FFFFFF',
  tabBarBorder: '#E2E8F0',
  tabInactive: '#94A3B8',
};

export const darkColors: ColorTokens = {
  background: '#0F172A',
  surface: '#1E293B',
  surfaceElevated: '#334155',
  surfaceMuted: '#1E293B',

  text: '#F8FAFC',
  textSecondary: '#94A3B8',
  textTertiary: '#64748B',
  textOnPrimary: '#FFFFFF',
  textOnDark: '#FFFFFF',

  primary: '#818CF8',
  primaryPressed: '#6366F1',
  primarySoft: '#312E81',
  primaryBorder: '#4338CA',

  buy: '#818CF8',
  buySoft: '#1E1B4B',
  wait: '#FB7185',
  waitSoft: '#4C0519',

  success: '#34D399',
  successSoft: '#064E3B',

  danger: '#F87171',
  dangerSoft: '#450A0A',
  warning: '#FBBF24',
  warningSoft: '#451A03',
  info: '#818CF8',
  infoSoft: '#312E81',

  border: '#334155',
  borderStrong: '#475569',
  borderLight: '#1E293B',
  divider: '#334155',

  overlay: 'rgba(15, 23, 42, 0.75)',
  shadow: '#000000',

  tabBar: '#1E293B',
  tabBarBorder: '#334155',
  tabInactive: '#64748B',
};
