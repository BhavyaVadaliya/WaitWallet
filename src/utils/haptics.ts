import { Platform } from 'react-native';
import * as Haptics from 'expo-haptics';

/**
 * Haptics are a nicety, never a requirement. Every call is fire and
 * forget: a device without a taptic engine, or a user who turned
 * haptics off in settings, must not produce an unhandled rejection.
 */

let enabled = true;

export function setHapticsEnabled(value: boolean): void {
  enabled = value;
}

const canVibrate = () => enabled && Platform.OS !== 'web';

export const haptics = {
  tap(): void {
    if (!canVibrate()) return;
    void Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light).catch(() => {});
  },
  press(): void {
    if (!canVibrate()) return;
    void Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Medium).catch(() => {});
  },
  select(): void {
    if (!canVibrate()) return;
    void Haptics.selectionAsync().catch(() => {});
  },
  success(): void {
    if (!canVibrate()) return;
    void Haptics.notificationAsync(Haptics.NotificationFeedbackType.Success).catch(() => {});
  },
  warning(): void {
    if (!canVibrate()) return;
    void Haptics.notificationAsync(Haptics.NotificationFeedbackType.Warning).catch(() => {});
  },
  error(): void {
    if (!canVibrate()) return;
    void Haptics.notificationAsync(Haptics.NotificationFeedbackType.Error).catch(() => {});
  },
};
