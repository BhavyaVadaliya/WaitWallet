import React, { type ReactNode } from 'react';
import { Modal, Pressable, ScrollView, StyleSheet, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { X } from 'lucide-react-native';

import { useTheme } from '@/theme';
import { IconButton } from './Button';
import { Text } from './Text';

/**
 * Bottom sheet built on the platform Modal rather than a gesture
 * library. It covers every case the app needs (pickers and confirms)
 * without adding a dependency that would require a development build.
 */
export function Sheet({
  visible,
  onClose,
  title,
  emoji,
  subtitle,
  children,
  /** Caps height so long lists scroll instead of pushing off-screen. */
  maxHeightRatio = 0.85,
}: {
  visible: boolean;
  onClose: () => void;
  title?: string;
  emoji?: string;
  subtitle?: string;
  children: ReactNode;
  maxHeightRatio?: number;
}) {
  const theme = useTheme();
  const insets = useSafeAreaInsets();

  return (
    <Modal
      visible={visible}
      transparent
      animationType="slide"
      onRequestClose={onClose}
      statusBarTranslucent
    >
      <View style={styles.root}>
        <Pressable
          accessibilityRole="button"
          accessibilityLabel="Close"
          style={[styles.backdrop, { backgroundColor: theme.colors.overlay }]}
          onPress={onClose}
        />

        <View
          style={{
            backgroundColor: theme.colors.surface,
            borderTopLeftRadius: theme.radius.xxl,
            borderTopRightRadius: theme.radius.xxl,
            paddingBottom: insets.bottom + theme.spacing.md,
            maxHeight: `${Math.round(maxHeightRatio * 100)}%`,
          }}
        >
          <View style={styles.grabberWrap}>
            <View style={[styles.grabber, { backgroundColor: theme.colors.borderStrong }]} />
          </View>

          {title ? (
            <View
              style={[
                styles.header,
                { paddingHorizontal: theme.spacing.md, paddingBottom: theme.spacing.sm },
              ]}
            >
              <View style={{ flex: 1 }}>
                <Text variant="title3">
                  {emoji ? `${emoji}  ` : ''}
                  {title}
                </Text>
                {subtitle ? (
                  <Text variant="subhead" tone="secondary">
                    {subtitle}
                  </Text>
                ) : null}
              </View>
              <IconButton icon={X} accessibilityLabel="Close" onPress={onClose} />
            </View>
          ) : null}

          <ScrollView
            contentContainerStyle={{
              paddingHorizontal: theme.spacing.md,
              paddingBottom: theme.spacing.md,
            }}
            keyboardShouldPersistTaps="handled"
            showsVerticalScrollIndicator={false}
          >
            {children}
          </ScrollView>
        </View>
      </View>
    </Modal>
  );
}

/** A selectable row for use inside a Sheet. */
export function SheetOption({
  label,
  description,
  emoji,
  selected,
  onPress,
}: {
  label: string;
  description?: string;
  emoji?: string;
  selected?: boolean;
  onPress: () => void;
}) {
  const theme = useTheme();

  return (
    <Pressable
      accessibilityRole="button"
      accessibilityState={{ selected: Boolean(selected) }}
      accessibilityLabel={label}
      onPress={onPress}
      style={({ pressed }) => [
        styles.option,
        {
          backgroundColor: selected
            ? theme.colors.primarySoft
            : pressed
              ? theme.colors.surfaceMuted
              : 'transparent',
          borderRadius: theme.radius.md,
          borderColor: selected ? theme.colors.primaryBorder : 'transparent',
        },
      ]}
    >
      {emoji ? <Text style={{ fontSize: 20 }}>{emoji}</Text> : null}
      <View style={{ flex: 1, gap: 2 }}>
        <Text variant="bodyStrong">{label}</Text>
        {description ? (
          <Text variant="subhead" tone="secondary">
            {description}
          </Text>
        ) : null}
      </View>
      {selected ? (
        <Text variant="bodyStrong" color={theme.colors.primary}>
          ✓
        </Text>
      ) : null}
    </Pressable>
  );
}

const styles = StyleSheet.create({
  root: { flex: 1, justifyContent: 'flex-end' },
  backdrop: { position: 'absolute', top: 0, left: 0, right: 0, bottom: 0 },
  grabberWrap: { alignItems: 'center', paddingTop: 10, paddingBottom: 6 },
  grabber: { width: 40, height: 4, borderRadius: 2 },
  header: { flexDirection: 'row', alignItems: 'flex-start', gap: 12 },
  option: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 12,
    paddingVertical: 14,
    paddingHorizontal: 12,
    borderWidth: 1,
  },
});
