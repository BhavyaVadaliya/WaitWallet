import React, { useState } from 'react';
import { StyleSheet, View, type StyleProp, type ViewStyle } from 'react-native';
import { Image } from 'expo-image';

import { useTheme } from '@/theme';
import { initials } from '@/utils/format';
import { Text } from './Text';

export type AvatarProps = {
  uri?: string | null;
  name?: string | null;
  size?: number;
  /** Shows a small ring, used to mark the signed-in user. */
  highlighted?: boolean;
  style?: StyleProp<ViewStyle>;
};

/**
 * Falls back to initials on a deterministic colour derived from the
 * name, so a user without a photo still has a stable visual identity.
 */
export function Avatar({ uri, name, size = 44, highlighted, style }: AvatarProps) {
  const theme = useTheme();
  const [failed, setFailed] = useState(false);

  const palette = [
    theme.colors.primary,
    theme.colors.info,
    theme.colors.wait,
    '#8C6FF0',
    '#E86FA6',
    '#5A6572',
  ];
  const seed = (name ?? '?').split('').reduce((acc, ch) => acc + ch.charCodeAt(0), 0);
  const fallbackColor = palette[seed % palette.length] ?? theme.colors.primary;

  const showImage = Boolean(uri) && !failed;

  return (
    <View
      style={[
        {
          width: size,
          height: size,
          borderRadius: size / 2,
          backgroundColor: showImage ? theme.colors.surfaceMuted : fallbackColor,
          borderWidth: highlighted ? 2 : StyleSheet.hairlineWidth,
          borderColor: highlighted ? theme.colors.primary : theme.colors.border,
          alignItems: 'center',
          justifyContent: 'center',
          overflow: 'hidden',
        },
        style,
      ]}
    >
      {showImage ? (
        <Image
          source={{ uri: uri! }}
          style={{ width: '100%', height: '100%' }}
          contentFit="cover"
          transition={160}
          onError={() => setFailed(true)}
          accessibilityIgnoresInvertColors
        />
      ) : (
        <Text
          color="#FFFFFF"
          style={{ fontSize: size * 0.36, lineHeight: size * 0.44, fontWeight: '700' }}
        >
          {initials(name)}
        </Text>
      )}
    </View>
  );
}

/** Overlapping avatars for group member previews. */
export function AvatarStack({
  people,
  size = 28,
  max = 4,
}: {
  people: { id: string; avatarUrl?: string | null; name?: string | null }[];
  size?: number;
  max?: number;
}) {
  const theme = useTheme();
  const shown = people.slice(0, max);
  const extra = people.length - shown.length;

  return (
    <View style={styles.stack}>
      {shown.map((person, index) => (
        <Avatar
          key={person.id}
          uri={person.avatarUrl}
          name={person.name}
          size={size}
          style={{ marginLeft: index === 0 ? 0 : -size * 0.3 }}
        />
      ))}
      {extra > 0 ? (
        <View
          style={{
            width: size,
            height: size,
            borderRadius: size / 2,
            marginLeft: -size * 0.3,
            backgroundColor: theme.colors.surfaceMuted,
            borderWidth: StyleSheet.hairlineWidth,
            borderColor: theme.colors.border,
            alignItems: 'center',
            justifyContent: 'center',
          }}
        >
          <Text variant="caption" tone="secondary">
            +{extra}
          </Text>
        </View>
      ) : null}
    </View>
  );
}

const styles = StyleSheet.create({
  stack: { flexDirection: 'row', alignItems: 'center' },
});
