import { Platform } from 'react-native';
import AsyncStorage from '@react-native-async-storage/async-storage';
import * as SecureStore from 'expo-secure-store';

/**
 * Session storage for Supabase auth.
 *
 * expo-secure-store is backed by the iOS keychain and Android keystore,
 * which is where a refresh token belongs. It has one awkward limit:
 * values above roughly 2 KB are rejected (and warn loudly). A Supabase
 * session with a large JWT can exceed that, so this adapter splits the
 * value into chunks and stores a small manifest under the real key.
 *
 * On web there is no secure store, so it falls back to AsyncStorage
 * (localStorage). That is a real downgrade, and the reason the web build
 * is for development convenience rather than production use.
 */

const CHUNK_SIZE = 1800;
const CHUNK_PREFIX = '__ww_chunks__:';

const isWeb = Platform.OS === 'web';

async function secureGet(key: string): Promise<string | null> {
  const head = await SecureStore.getItemAsync(key);
  if (head === null) return null;

  if (!head.startsWith(CHUNK_PREFIX)) return head;

  const count = Number.parseInt(head.slice(CHUNK_PREFIX.length), 10);
  if (!Number.isFinite(count) || count <= 0) return null;

  const parts: string[] = [];
  for (let i = 0; i < count; i += 1) {
    const part = await SecureStore.getItemAsync(`${key}.${i}`);
    // A missing chunk means the value is corrupt; treat it as absent so
    // the user is asked to sign in again rather than crashing.
    if (part === null) return null;
    parts.push(part);
  }
  return parts.join('');
}

async function secureSet(key: string, value: string): Promise<void> {
  // Clear any previous chunks before writing, so shrinking a value does
  // not leave stale tail chunks behind.
  await secureRemove(key);

  if (value.length <= CHUNK_SIZE) {
    await SecureStore.setItemAsync(key, value);
    return;
  }

  const count = Math.ceil(value.length / CHUNK_SIZE);
  for (let i = 0; i < count; i += 1) {
    await SecureStore.setItemAsync(
      `${key}.${i}`,
      value.slice(i * CHUNK_SIZE, (i + 1) * CHUNK_SIZE),
    );
  }
  await SecureStore.setItemAsync(key, `${CHUNK_PREFIX}${count}`);
}

async function secureRemove(key: string): Promise<void> {
  const head = await SecureStore.getItemAsync(key).catch(() => null);

  if (head?.startsWith(CHUNK_PREFIX)) {
    const count = Number.parseInt(head.slice(CHUNK_PREFIX.length), 10);
    if (Number.isFinite(count)) {
      for (let i = 0; i < count; i += 1) {
        await SecureStore.deleteItemAsync(`${key}.${i}`).catch(() => {});
      }
    }
  }

  await SecureStore.deleteItemAsync(key).catch(() => {});
}

export const sessionStorageAdapter = {
  getItem: async (key: string): Promise<string | null> => {
    try {
      return isWeb ? await AsyncStorage.getItem(key) : await secureGet(key);
    } catch {
      return null;
    }
  },
  setItem: async (key: string, value: string): Promise<void> => {
    try {
      if (isWeb) await AsyncStorage.setItem(key, value);
      else await secureSet(key, value);
    } catch (error) {
      console.error('[waitwallet] failed to persist session', error);
    }
  },
  removeItem: async (key: string): Promise<void> => {
    try {
      if (isWeb) await AsyncStorage.removeItem(key);
      else await secureRemove(key);
    } catch {
      // Nothing useful to do; the in-memory session is already cleared.
    }
  },
};
