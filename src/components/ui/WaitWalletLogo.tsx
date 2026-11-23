import React from 'react';
import { View, type ViewStyle } from 'react-native';
import Svg, { Defs, LinearGradient, Stop, Rect, Circle, Path } from 'react-native-svg';

export type WaitWalletLogoProps = {
  size?: number;
  style?: ViewStyle;
};

/**
 * WaitWallet brand logo:
 * Stylized rounded wallet with an integrated timer clock,
 * featuring the vibrant Coral (#F16D82) to Indigo (#6258E8) gradient.
 */
export function WaitWalletLogo({ size = 64, style }: WaitWalletLogoProps) {
  return (
    <View
      style={[{ width: size, height: size, alignItems: 'center', justifyContent: 'center' }, style]}
    >
      <Svg width={size} height={size} viewBox="0 0 72 72" fill="none">
        <Defs>
          <LinearGradient id="logoGrad" x1="0%" y1="0%" x2="100%" y2="100%">
            <Stop offset="0%" stopColor="#F16D82" />
            <Stop offset="100%" stopColor="#6258E8" />
          </LinearGradient>
          <LinearGradient id="glowGrad" x1="0%" y1="0%" x2="100%" y2="100%">
            <Stop offset="0%" stopColor="#EFEEFF" stopOpacity="0.8" />
            <Stop offset="100%" stopColor="#E9E8FF" stopOpacity="0.4" />
          </LinearGradient>
        </Defs>

        {/* Outer Wallet Body */}
        <Rect
          x="10"
          y="18"
          width="52"
          height="40"
          rx="12"
          stroke="url(#logoGrad)"
          strokeWidth="4"
          strokeLinecap="round"
          strokeLinejoin="round"
        />

        {/* Top Wallet Arch / Card Slot */}
        <Path
          d="M18 18V15C18 12.2386 20.2386 10 23 10H49C51.7614 10 54 12.2386 54 15V18"
          stroke="url(#logoGrad)"
          strokeWidth="3.5"
          strokeLinecap="round"
        />

        {/* Right Clasp / Pocket */}
        <Path
          d="M48 30H58C60.2091 30 62 31.7909 62 34V42C62 44.2091 60.2091 46 58 46H48"
          stroke="url(#logoGrad)"
          strokeWidth="3.5"
          strokeLinecap="round"
          strokeLinejoin="round"
        />

        {/* Clasp Dot */}
        <Circle cx="54" cy="38" r="2.5" fill="url(#logoGrad)" />

        {/* Interior Clock / Timer Face ("Wait") */}
        <Circle cx="30" cy="38" r="10" stroke="url(#logoGrad)" strokeWidth="3.2" />

        {/* Clock Hands at 10:10 */}
        <Path
          d="M30 33.5V38L33.5 40"
          stroke="url(#logoGrad)"
          strokeWidth="2.8"
          strokeLinecap="round"
          strokeLinejoin="round"
        />
      </Svg>
    </View>
  );
}
