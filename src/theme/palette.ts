/**
 * WaitWallet brand palette · Light-first Modern Consumer Redesign
 *
 * Primary Indigo & Secondary Lavender with BUY Green and WAIT Coral.
 * Clean, bright, friendly, and professional shopping-community aesthetic.
 */

export const brand = {
  primary: '#6258E8',
  primaryDark: '#5147D6',
  primaryLight: '#EFEEFF',
  secondaryLavender: '#E9E8FF',

  dark: '#20243A',
  green: '#20A875',
  coral: '#F16D82',
  mint: '#E7F7EF',

  background: '#F7F8FC',
  screen: '#FFFFFF',
  secondaryBackground: '#F1F4FB',
  white: '#FFFFFF',

  text: '#20243A',
  textSecondary: '#73788D',
  textMuted: '#A0A5B5',

  border: '#E9EBF2',
  divider: '#EEF0F5',
  danger: '#E45D66',
  warning: '#E9A23B',
} as const;

/** Supporting tints for subtle badges, highlights and chips */
export const support = {
  greenSoft: '#E7F7EF',
  greenDeep: '#188E62',
  coralSoft: '#FFF0F2',
  coralDeep: '#D84F65',
  amberSoft: '#FFF8EC',
  indigoSoft: '#EFEEFF',
  indigoDeep: '#5147D6',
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

  /** The "BUY" side of every vote visualisation. */
  buy: string;
  buySoft: string;
  /** The "WAIT" side of every vote visualisation. */
  wait: string;
  waitSoft: string;

  danger: string;
  dangerSoft: string;
  warning: string;
  warningSoft: string;
  info: string;
  infoSoft: string;

  border: string;
  borderStrong: string;
  divider: string;

  /** Scrim behind modals. */
  overlay: string;
  shadow: string;

  tabBar: string;
  tabBarBorder: string;
  tabInactive: string;
};

export const lightColors: ColorTokens = {
  background: '#F7F8FC',
  surface: '#FFFFFF',
  surfaceElevated: '#FFFFFF',
  surfaceMuted: '#F1F4FB',

  text: '#20243A',
  textSecondary: '#73788D',
  textTertiary: '#A0A5B5',
  textOnPrimary: '#FFFFFF',
  textOnDark: '#FFFFFF',

  primary: '#6258E8',
  primaryPressed: '#5147D6',
  primarySoft: '#EFEEFF',
  primaryBorder: '#D8D5FC',

  buy: '#20A875',
  buySoft: '#E7F7EF',
  wait: '#F16D82',
  waitSoft: '#FFF0F2',

  danger: '#E45D66',
  dangerSoft: '#FDE8E9',
  warning: '#E9A23B',
  warningSoft: '#FEF5E7',
  info: '#6258E8',
  infoSoft: '#EFEEFF',

  border: '#E9EBF2',
  borderStrong: '#D6D9E5',
  divider: '#EEF0F5',

  overlay: 'rgba(32, 36, 58, 0.45)',
  shadow: '#20243A',

  tabBar: '#FFFFFF',
  tabBarBorder: '#EEF0F5',
  tabInactive: '#73788D',
};

export const darkColors: ColorTokens = {
  background: '#121526',
  surface: '#1A1E36',
  surfaceElevated: '#222846',
  surfaceMuted: '#2A3052',

  text: '#F0F2FA',
  textSecondary: '#9BA3BF',
  textTertiary: '#6C7491',
  textOnPrimary: '#FFFFFF',
  textOnDark: '#FFFFFF',

  primary: '#7B73F0',
  primaryPressed: '#6258E8',
  primarySoft: '#252654',
  primaryBorder: '#3E4085',

  buy: '#2CC48D',
  buySoft: '#153828',
  wait: '#F57F92',
  waitSoft: '#3D1D24',

  danger: '#F2757E',
  dangerSoft: '#3D1D22',
  warning: '#F5B353',
  warningSoft: '#3D2D18',
  info: '#7B73F0',
  infoSoft: '#252654',

  border: '#2C3355',
  borderStrong: '#3D4672',
  divider: '#242A4A',

  overlay: 'rgba(10, 12, 22, 0.65)',
  shadow: '#000000',

  tabBar: '#15182D',
  tabBarBorder: '#242A4A',
  tabInactive: '#6C7491',
};
