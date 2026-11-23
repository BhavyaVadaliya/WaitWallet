/**
 * Runtime configuration, read once from the Expo public env.
 *
 * Only EXPO_PUBLIC_* variables exist in the bundle. The service-role key
 * is deliberately absent and must never be referenced from this file or
 * anything it imports.
 */

type EnvState =
  | { configured: true; supabaseUrl: string; supabaseAnonKey: string }
  | { configured: false; supabaseUrl: null; supabaseAnonKey: null; reason: string };

const FALLBACK_SUPABASE_URL = 'https://hghwlfyfkyuackxxhpsk.supabase.co';
const FALLBACK_SUPABASE_ANON_KEY =
  'eyJhbGciOiJIUzI1NiIsInR5cCI6IkpXVCJ9.eyJpc3MiOiJzdXBhYmFzZSIsInJlZiI6ImhnaHdsZnlma3l1YWNreHhocHNrIiwicm9sZSI6ImFub24iLCJpYXQiOjE3OTUxNjQxOTIsImV4cCI6MjExMDc0MDE5Mn0.fxrijFD4TzkvWF9LMFd1U4_Jw87h_URik6HkUUGEiw4';

function readEnv(): EnvState {
  const url = process.env.EXPO_PUBLIC_SUPABASE_URL?.trim() || FALLBACK_SUPABASE_URL;
  const key = process.env.EXPO_PUBLIC_SUPABASE_ANON_KEY?.trim() || FALLBACK_SUPABASE_ANON_KEY;

  if (!url || !key) {
    return {
      configured: false,
      supabaseUrl: null,
      supabaseAnonKey: null,
      reason:
        'EXPO_PUBLIC_SUPABASE_URL and EXPO_PUBLIC_SUPABASE_ANON_KEY are not set. ' +
        'Copy .env.example to .env and fill them in, then restart with `npx expo start --clear`.',
    };
  }

  if (!/^https?:\/\//.test(url)) {
    return {
      configured: false,
      supabaseUrl: null,
      supabaseAnonKey: null,
      reason: `EXPO_PUBLIC_SUPABASE_URL must start with https:// (received "${url}").`,
    };
  }

  return { configured: true, supabaseUrl: url, supabaseAnonKey: key };
}

export const env = readEnv();

/** True when the app can talk to a real backend. */
export const isBackendConfigured = env.configured;

export const appConfig = {
  name: 'WaitWallet',
  tagline: 'Think twice. Buy once.',
  taglineEmoji: '💚',
  supportEmail: 'support@waitwallet.example.com',

  /** Optional. Push registration is skipped entirely when absent. */
  easProjectId: process.env.EXPO_PUBLIC_EAS_PROJECT_ID?.trim() || null,
  appUrl: process.env.EXPO_PUBLIC_APP_URL?.trim() || 'https://waitwallet.example.com',
  environment: process.env.EXPO_PUBLIC_ENV ?? 'development',

  limits: {
    maxImagesPerRequest: 4,
    maxImageBytes: 5 * 1024 * 1024,
    feedPageSize: 10,
    commentsPageSize: 20,
    notificationsPageSize: 25,
    gameRounds: 5,
  },

  voting: {
    /** Offered in the create form, in hours. */
    durationOptions: [12, 24, 48, 72, 168] as const,
    defaultDurationHours: 72,
  },
} as const;

/**
 * Push notifications are an optional enhancement. Everything in the app
 * works without them; this flag only gates token registration.
 */
export const isPushAvailable = Boolean(appConfig.easProjectId);
