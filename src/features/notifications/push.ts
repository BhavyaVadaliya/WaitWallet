import { Platform } from 'react-native';
import * as Device from 'expo-device';
import * as Notifications from 'expo-notifications';
// Imported by name as well as through the namespace: the enums are
// re-exported types, which namespace-aware linters cannot resolve.
import { AndroidImportance, IosAuthorizationStatus } from 'expo-notifications';

import { appConfig, isPushAvailable } from '@/constants/config';
import { registerPushToken, removePushToken } from '@/services/notifications';

/**
 * Push notifications are OPTIONAL.
 *
 * Nothing in WaitWallet depends on them: the in-app inbox is the
 * primary channel and is written by database triggers. This module is
 * a thin, failure-tolerant wrapper so that a missing EAS project id, a
 * simulator, or a denied permission simply means "no push" rather than
 * an error the user has to deal with.
 *
 * Known limitation, straight from the Expo docs: remote push does not
 * work in Expo Go on Android from SDK 53 onwards. A development build
 * is required to test it. Local notifications still work in Expo Go.
 */

export type PushSetupResult =
  | { status: 'registered'; token: string }
  | { status: 'unavailable'; reason: string };

/** Call once at startup so banners appear while the app is foregrounded. */
export function configureNotificationHandler(): void {
  Notifications.setNotificationHandler({
    handleNotification: async () => ({
      shouldPlaySound: false,
      shouldSetBadge: true,
      // shouldShowAlert is deprecated in SDK 58 in favour of these two.
      shouldShowBanner: true,
      shouldShowList: true,
    }),
  });
}

/**
 * Android requires a channel to exist BEFORE a token is requested,
 * because the Android 13 permission prompt is tied to one.
 */
async function ensureAndroidChannel(): Promise<void> {
  if (Platform.OS !== 'android') return;

  await Notifications.setNotificationChannelAsync('default', {
    name: 'WaitWallet',
    importance: AndroidImportance.DEFAULT,
    vibrationPattern: [0, 200, 150, 200],
    lightColor: '#269A68',
  }).catch(() => {});
}

export async function registerForPush(userId: string): Promise<PushSetupResult> {
  if (!isPushAvailable) {
    return {
      status: 'unavailable',
      reason:
        'Push is not configured. Set EXPO_PUBLIC_EAS_PROJECT_ID in your .env to enable it. ' +
        'In-app notifications work regardless.',
    };
  }

  if (!Device.isDevice) {
    return {
      status: 'unavailable',
      reason: 'Push notifications need a physical device. Simulators cannot receive them.',
    };
  }

  try {
    await ensureAndroidChannel();

    const existing = await Notifications.getPermissionsAsync();
    let granted = existing.granted || existing.ios?.status === IosAuthorizationStatus.PROVISIONAL;

    if (!granted) {
      const requested = await Notifications.requestPermissionsAsync({
        ios: { allowAlert: true, allowBadge: true, allowSound: true },
      });
      granted = requested.granted || requested.ios?.status === IosAuthorizationStatus.PROVISIONAL;
    }

    if (!granted) {
      return {
        status: 'unavailable',
        reason: 'Notification permission was declined. You can change this in system settings.',
      };
    }

    const token = await Notifications.getExpoPushTokenAsync({
      projectId: appConfig.easProjectId!,
    });

    await registerPushToken({
      userId,
      token: token.data,
      platform: Platform.OS === 'ios' ? 'ios' : Platform.OS === 'android' ? 'android' : 'web',
      deviceName: Device.deviceName,
    });

    return { status: 'registered', token: token.data };
  } catch (error) {
    return {
      status: 'unavailable',
      reason:
        error instanceof Error
          ? `Push could not be set up: ${error.message}`
          : 'Push could not be set up on this device.',
    };
  }
}

export async function unregisterPush(token: string): Promise<void> {
  await removePushToken(token).catch(() => {});
}
