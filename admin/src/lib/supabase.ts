import { createClient, type SupabaseClient } from '@supabase/supabase-js';

import type { Database } from '@shared/types/database';

/**
 * The admin dashboard authenticates REAL ADMIN USERS and relies on the
 * same Row Level Security as the mobile app, plus the is_admin() checks
 * baked into the policies.
 *
 * It deliberately uses the ANON key. The service-role key bypasses RLS
 * entirely; shipping it to a browser would hand every visitor full
 * database access the moment they open devtools. If a future feature
 * genuinely needs to bypass RLS, it belongs in an Edge Function with
 * the key held server-side.
 */
const url = import.meta.env.VITE_SUPABASE_URL as string | undefined;
const anonKey = import.meta.env.VITE_SUPABASE_ANON_KEY as string | undefined;

export const isConfigured = Boolean(url && anonKey);

export const configurationError = isConfigured
  ? null
  : 'VITE_SUPABASE_URL and VITE_SUPABASE_ANON_KEY are not set. Copy admin/.env.example to admin/.env and fill them in.';

export const supabase: SupabaseClient<Database> = createClient<Database>(
  url ?? 'http://localhost:54321',
  anonKey ?? 'missing-anon-key',
  {
    auth: {
      persistSession: true,
      autoRefreshToken: true,
      detectSessionInUrl: true,
    },
  },
);
