import 'react-native-url-polyfill/auto';

import { AppState, Platform } from 'react-native';
import { createClient, type SupabaseClient } from '@supabase/supabase-js';

import { env } from '@/constants/config';
import type { Database } from '@/types/database';
import { sessionStorageAdapter } from './storage-adapter';

export type TypedSupabaseClient = SupabaseClient<Database>;

/**
 * The Supabase client is created lazily and only once.
 *
 * When the environment is not configured we deliberately do NOT create a
 * client against a placeholder URL - that produces confusing network
 * errors deep inside screens. Instead `supabase` throws a clear message,
 * and `isBackendConfigured` lets the UI show a setup screen instead.
 */
let client: TypedSupabaseClient | null = null;

function createSupabaseClient(): TypedSupabaseClient {
  if (!env.configured) {
    throw new Error(`[WaitWallet] Supabase is not configured.\n\n${env.reason}`);
  }

  return createClient<Database>(env.supabaseUrl, env.supabaseAnonKey, {
    auth: {
      storage: sessionStorageAdapter,
      autoRefreshToken: true,
      persistSession: true,
      // React Native has no URL bar to parse a magic-link fragment from.
      detectSessionInUrl: Platform.OS === 'web',
      flowType: 'pkce',
    },
    global: {
      headers: { 'x-client-info': 'waitwallet-mobile' },
    },
    realtime: {
      params: { eventsPerSecond: 4 },
    },
  });
}

export function getSupabase(): TypedSupabaseClient {
  if (!client) client = createSupabaseClient();
  return client;
}

/**
 * Convenience proxy so call sites can `import { supabase }` and use it
 * directly, while construction still happens on first use.
 */
export const supabase: TypedSupabaseClient = new Proxy({} as TypedSupabaseClient, {
  get(_target, prop, receiver) {
    const instance = getSupabase() as unknown as Record<string | symbol, unknown>;
    const value = Reflect.get(instance, prop, receiver);
    return typeof value === 'function' ? value.bind(instance) : value;
  },
});

/**
 * Supabase refreshes tokens on a timer. That timer does not fire while
 * the app is backgrounded on a device, so we stop it on background and
 * start it again on foreground; otherwise the first request after a long
 * background stint fails with an expired token.
 *
 * Returns a cleanup function. Safe to call on web, where it is a no-op.
 */
export function startAuthAutoRefresh(): () => void {
  if (Platform.OS === 'web' || !env.configured) return () => {};

  const subscription = AppState.addEventListener('change', (state) => {
    if (state === 'active') getSupabase().auth.startAutoRefresh();
    else getSupabase().auth.stopAutoRefresh();
  });

  getSupabase().auth.startAutoRefresh();

  return () => {
    subscription.remove();
    getSupabase().auth.stopAutoRefresh();
  };
}

/** Public URL for an object in one of the app's storage buckets. */
export function storageUrl(bucket: string, path: string | null | undefined): string | null {
  if (!path) return null;
  if (/^https?:\/\//.test(path)) return path;
  if (!env.configured) return null;
  return getSupabase().storage.from(bucket).getPublicUrl(path).data.publicUrl;
}

/** Creates a short-lived signed URL for private or restricted media. */
export async function createSignedStorageUrl(
  bucket: string,
  path: string,
  expiresInSeconds = 3600,
): Promise<string | null> {
  if (!path) return null;
  if (/^https?:\/\//.test(path)) return path;
  if (!env.configured) return null;
  const { data, error } = await getSupabase()
    .storage.from(bucket)
    .createSignedUrl(path, expiresInSeconds);
  if (error || !data?.signedUrl) return null;
  return data.signedUrl;
}

/** Reset between tests. Not used by application code. */
export function __resetSupabaseClientForTests(): void {
  client = null;
}
