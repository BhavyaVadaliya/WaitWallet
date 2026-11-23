import React, { useState } from 'react';
import { Alert, Pressable, ScrollView, StyleSheet, View } from 'react-native';
import { Image } from 'expo-image';
import * as ImagePicker from 'expo-image-picker';
import { Camera, ImagePlus, X } from 'lucide-react-native';

import { Text } from '@/components/ui';
import { appConfig } from '@/constants/config';
import { useTheme } from '@/theme';
import { haptics } from '@/utils/haptics';

export type ImagePickerRowProps = {
  value: string[];
  onChange: (next: string[]) => void;
  max?: number;
};

/**
 * Local image selection.
 *
 * Files are NOT uploaded here - the picker only collects local URIs.
 * Uploading happens after the request row exists, so every object can
 * be stored under `<userId>/<requestId>/`, which is what the storage
 * policy requires.
 */
export function ImagePickerRow({
  value,
  onChange,
  max = appConfig.limits.maxImagesPerRequest,
}: ImagePickerRowProps) {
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

  return (
    <View style={{ gap: theme.spacing.sm }}>
      <ScrollView
        horizontal
        showsHorizontalScrollIndicator={false}
        contentContainerStyle={{ gap: 10, paddingRight: 16 }}
      >
        {value.map((uri, index) => (
          <View key={`${uri}-${index}`} style={styles.thumbWrap}>
            <Image
              source={{ uri }}
              style={[styles.thumb, { borderRadius: theme.radius.md }]}
              contentFit="cover"
              accessibilityIgnoresInvertColors
            />
            <Pressable
              accessibilityRole="button"
              accessibilityLabel={`Remove image ${index + 1}`}
              onPress={() => remove(index)}
              style={[styles.removeButton, { backgroundColor: theme.colors.danger }]}
            >
              <X size={13} color="#FFFFFF" strokeWidth={3} />
            </Pressable>
            {index === 0 ? (
              <View style={[styles.coverTag, { backgroundColor: theme.colors.primary }]}>
                <Text variant="caption" color={theme.colors.textOnPrimary}>
                  Cover
                </Text>
              </View>
            ) : null}
          </View>
        ))}

        {!atLimit ? (
          <>
            <Pressable
              accessibilityRole="button"
              accessibilityLabel="Add an image from your photos"
              disabled={busy}
              onPress={() => void addFrom('library')}
              style={[
                styles.addTile,
                {
                  borderColor: theme.colors.borderStrong,
                  borderRadius: theme.radius.md,
                  backgroundColor: theme.colors.surface,
                  opacity: busy ? 0.6 : 1,
                },
              ]}
            >
              <ImagePlus size={22} color={theme.colors.primary} />
              <Text variant="caption" tone="secondary">
                Photos
              </Text>
            </Pressable>

            <Pressable
              accessibilityRole="button"
              accessibilityLabel="Take a photo"
              disabled={busy}
              onPress={() => void addFrom('camera')}
              style={[
                styles.addTile,
                {
                  borderColor: theme.colors.borderStrong,
                  borderRadius: theme.radius.md,
                  backgroundColor: theme.colors.surface,
                  opacity: busy ? 0.6 : 1,
                },
              ]}
            >
              <Camera size={22} color={theme.colors.primary} />
              <Text variant="caption" tone="secondary">
                Camera
              </Text>
            </Pressable>
          </>
        ) : null}
      </ScrollView>

      <Text variant="caption" tone="tertiary">
        {value.length} of {max} added. The first image is used as the cover. 📸
      </Text>
    </View>
  );
}

const styles = StyleSheet.create({
  thumbWrap: { position: 'relative' },
  thumb: { width: 96, height: 96 },
  removeButton: {
    position: 'absolute',
    top: -6,
    right: -6,
    width: 24,
    height: 24,
    borderRadius: 12,
    alignItems: 'center',
    justifyContent: 'center',
  },
  coverTag: {
    position: 'absolute',
    bottom: 6,
    left: 6,
    paddingHorizontal: 6,
    paddingVertical: 2,
    borderRadius: 6,
  },
  addTile: {
    width: 96,
    height: 96,
    borderWidth: 1.5,
    borderStyle: 'dashed',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 4,
  },
});
