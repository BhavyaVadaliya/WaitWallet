import React, { useState } from 'react';
import { Alert, Pressable, StyleSheet, View } from 'react-native';
import { Image } from 'expo-image';
import * as ImagePicker from 'expo-image-picker';
import { Camera, Plus, X } from 'lucide-react-native';

import { Text } from '@/components/ui';
import { appConfig } from '@/constants/config';
import { useTheme } from '@/theme';
import { haptics } from '@/utils/haptics';

export type ImagePickerGridProps = {
  value: string[];
  onChange: (next: string[]) => void;
  max?: number;
};

export function ImagePickerGrid({
  value,
  onChange,
  max = appConfig.limits.maxImagesPerRequest,
}: ImagePickerGridProps) {
  const theme = useTheme();
  const [busy, setBusy] = useState(false);

  const atLimit = value.length >= max;

  const addFrom = async (source: 'library' | 'camera') => {
    if (atLimit) {
      Alert.alert('That is the limit', `You can add up to ${max} images.`);
      return;
    }

    setBusy(true);
    try {
      const permission =
        source === 'camera'
          ? await ImagePicker.requestCameraPermissionsAsync()
          : await ImagePicker.requestMediaLibraryPermissionsAsync();

      if (!permission.granted) {
        Alert.alert(
          'Permission needed',
          source === 'camera'
            ? 'WaitWallet needs camera access to take a photo. You can enable it in Settings.'
            : 'WaitWallet needs photo access to add pictures. You can enable it in Settings.',
        );
        return;
      }

      const result =
        source === 'camera'
          ? await ImagePicker.launchCameraAsync({
              quality: 0.7,
              allowsEditing: true,
              aspect: [4, 3],
            })
          : await ImagePicker.launchImageLibraryAsync({
              quality: 0.7,
              allowsMultipleSelection: true,
              selectionLimit: max - value.length,
            });

      if (result.canceled || !result.assets) return;

      const uris = result.assets
        .map((asset) => asset.uri)
        .filter((uri): uri is string => Boolean(uri));

      onChange([...value, ...uris].slice(0, max));
      haptics.success();
    } catch {
      Alert.alert('That did not work', 'We could not open your photos. Please try again.');
    } finally {
      setBusy(false);
    }
  };

  const remove = (index: number) => {
    haptics.tap();
    onChange(value.filter((_, i) => i !== index));
  };

  // 6 slots total (3x2 or 2x3 grid)
  const slots = Array.from({ length: max }, (_, index) => index);

  return (
    <View style={{ gap: theme.spacing.md }}>
      {/* Top Camera Capture Button */}
      <Pressable
        accessibilityRole="button"
        accessibilityLabel="Capture photo with camera"
        disabled={busy || atLimit}
        onPress={() => void addFrom('camera')}
        style={({ pressed }) => [
          styles.captureHero,
          {
            backgroundColor: theme.colors.surfaceMuted,
            borderColor: theme.colors.border,
            borderRadius: theme.radius.xl,
            opacity: pressed ? 0.8 : atLimit ? 0.6 : 1,
          },
        ]}
      >
        <View
          style={[
            styles.cameraCircle,
            { backgroundColor: theme.colors.surface, borderColor: theme.colors.border },
          ]}
        >
          <Camera size={26} color={theme.colors.primary} />
        </View>
        <Text variant="bodyStrong" color={theme.colors.text}>
          Capture
        </Text>
        <Text variant="caption" tone="secondary">
          Snap a quick picture of the product
        </Text>
      </Pressable>

      {/* 6-slot Grid */}
      <View style={styles.grid}>
        {slots.map((index) => {
          const uri = value[index];
          if (uri) {
            return (
              <View
                key={`slot-${index}`}
                style={[
                  styles.slot,
                  {
                    backgroundColor: theme.colors.surface,
                    borderColor: theme.colors.border,
                    borderRadius: theme.radius.lg,
                  },
                ]}
              >
                <Image
                  source={{ uri }}
                  style={[styles.slotImage, { borderRadius: theme.radius.lg - 2 }]}
                  contentFit="cover"
                  accessibilityIgnoresInvertColors
                />
                <Pressable
                  accessibilityRole="button"
                  accessibilityLabel={`Remove image ${index + 1}`}
                  onPress={() => remove(index)}
                  style={[styles.removeBadge, { backgroundColor: theme.colors.danger }]}
                >
                  <X size={12} color="#FFFFFF" strokeWidth={3} />
                </Pressable>
                {index === 0 ? (
                  <View style={[styles.coverTag, { backgroundColor: theme.colors.primary }]}>
                    <Text
                      variant="caption"
                      color={theme.colors.textOnPrimary}
                      style={{ fontSize: 10 }}
                    >
                      Cover
                    </Text>
                  </View>
                ) : null}
              </View>
            );
          }

          return (
            <Pressable
              key={`slot-${index}`}
              accessibilityRole="button"
              accessibilityLabel={`Add image to slot ${index + 1}`}
              disabled={busy}
              onPress={() => void addFrom('library')}
              style={({ pressed }) => [
                styles.slot,
                styles.emptySlot,
                {
                  backgroundColor: theme.colors.surfaceMuted,
                  borderColor: theme.colors.border,
                  borderRadius: theme.radius.lg,
                  opacity: pressed ? 0.7 : 1,
                },
              ]}
            >
              <Plus size={24} color={theme.colors.primary} />
            </Pressable>
          );
        })}
      </View>

      <Text variant="caption" tone="tertiary" align="center">
        {value.length} of {max} photos added. First photo is used as cover preview.
      </Text>
    </View>
  );
}

const styles = StyleSheet.create({
  captureHero: {
    paddingVertical: 20,
    alignItems: 'center',
    justifyContent: 'center',
    borderWidth: 1,
    gap: 6,
  },
  cameraCircle: {
    width: 56,
    height: 56,
    borderRadius: 28,
    alignItems: 'center',
    justifyContent: 'center',
    borderWidth: 1,
    marginBottom: 4,
  },
  grid: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: 12,
    justifyContent: 'space-between',
  },
  slot: {
    width: '30%',
    aspectRatio: 1,
    borderWidth: 1,
    position: 'relative',
    overflow: 'hidden',
  },
  slotImage: {
    width: '100%',
    height: '100%',
  },
  emptySlot: {
    borderStyle: 'dashed',
    alignItems: 'center',
    justifyContent: 'center',
  },
  removeBadge: {
    position: 'absolute',
    top: 4,
    right: 4,
    width: 22,
    height: 22,
    borderRadius: 11,
    alignItems: 'center',
    justifyContent: 'center',
  },
  coverTag: {
    position: 'absolute',
    bottom: 4,
    left: 4,
    paddingHorizontal: 5,
    paddingVertical: 1,
    borderRadius: 4,
  },
});
