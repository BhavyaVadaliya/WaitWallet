import { create } from 'zustand';
import type { Session, User } from '@supabase/supabase-js';

import { getSupabase } from '@/lib/supabase';
import { isBackendConfigured } from '@/constants/config';
import type { ProfileRow } from '@/types/database';

export type AuthStatus = 'loading' | 'signedOut' | 'signedIn';

type AuthState = {
  status: AuthStatus;
  session: Session | null;
  user: User | null;
  profile: ProfileRow | null;
  /** True once the initial session restore has settled. */
  initialised: boolean;
  /**
   * True while the user is here from a password-reset link.
   *
   * Supabase signs the user IN to deliver a recovery link, so without
   * this flag a reset would look exactly like a normal sign-in and the
   * router would drop them on the feed — with no way to actually set a
   * new password. AuthGate pins them to the reset screen until they do.
   */
  recoveryMode: boolean;
  /**
   * Where to go once the user finishes signing in.
   *
   * Set by a deep link that needed authentication first (an invite
   * link, say). It lives in the store rather than as a route param so
   * AuthGate can consume it; a param on the sign-in screen would race
   * with the gate's own redirect to the feed.
   */
  pendingRedirect: string | null;

  setSession: (session: Session | null) => void;
  setProfile: (profile: ProfileRow | null) => void;
  setRecoveryMode: (value: boolean) => void;
  setPendingRedirect: (href: string | null) => void;
  /** Returns the pending redirect and clears it, so it fires once. */
  consumePendingRedirect: () => string | null;
  /** Reads the persisted session and subscribes to auth changes. */
  bootstrap: () => Promise<() => void>;
  refreshProfile: () => Promise<ProfileRow | null>;
  signOut: () => Promise<void>;
};

export const useAuthStore = create<AuthState>((set, get) => ({
  status: 'loading',
  session: null,
  user: null,
  profile: null,
  initialised: false,
  recoveryMode: false,
  pendingRedirect: null,

  setSession: (session) =>
    set({
      session,
      user: session?.user ?? null,
      status: session ? 'signedIn' : 'signedOut',
      // Drop a stale profile when the session goes away.
      profile: session ? get().profile : null,
    }),

  setProfile: (profile) => set({ profile }),

  setRecoveryMode: (value) => set({ recoveryMode: value }),

  setPendingRedirect: (href) => set({ pendingRedirect: href }),

  consumePendingRedirect: () => {
    const href = get().pendingRedirect;
    if (href) set({ pendingRedirect: null });
    return href;
  },

  bootstrap: async () => {
    if (!isBackendConfigured) {
      set({ status: 'signedOut', initialised: true });
      return () => {};
    }

    const supabase = getSupabase();

    try {
      const { data, error } = await supabase.auth.getSession();
      if (error) throw error;
      get().setSession(data.session);
    } catch {
      // A corrupt or unreadable stored session should land the user on
      // the welcome screen, not crash the app.
      get().setSession(null);
    } finally {
      set({ initialised: true });
    }

    if (get().session) {
      void get().refreshProfile();
    }

    const { data: subscription } = supabase.auth.onAuthStateChange((event, session) => {
      // Supabase delivers a password-reset link by signing the user in
      // and emitting PASSWORD_RECOVERY. Record it before the session is
      // applied, so the router never gets a frame where this looks like
      // an ordinary sign-in.
      if (event === 'PASSWORD_RECOVERY') {
        set({ recoveryMode: true });
      }

      get().setSession(session);

      if (session && event !== 'TOKEN_REFRESHED') {
        void get().refreshProfile();
      }
    });

    return () => subscription.subscription.unsubscribe();
  },

  refreshProfile: async () => {
    const userId = get().user?.id;
    if (!userId || !isBackendConfigured) return null;

    const { data, error } = await getSupabase()
      .from('profiles')
      .select('*')
      .eq('id', userId)
      .maybeSingle();

    if (error) {
      console.warn('[waitwallet] could not load profile', error.message);
      return null;
    }

    set({ profile: data ?? null });
    return data ?? null;
  },

  signOut: async () => {
    if (isBackendConfigured) {
      await getSupabase()
        .auth.signOut()
        .catch(() => {});
    }
    set({
      session: null,
      user: null,
      profile: null,
      status: 'signedOut',
      recoveryMode: false,
      pendingRedirect: null,
    });
  },
}));

/** Narrow selector hooks, so components re-render only on what they use. */
export const useSession = () => useAuthStore((s) => s.session);
export const useCurrentUser = () => useAuthStore((s) => s.user);
export const useProfile = () => useAuthStore((s) => s.profile);
export const useAuthStatus = () => useAuthStore((s) => s.status);

/**
 * The signed-in user's id, or null. Most queries are disabled until this
 * is non-null, which prevents a burst of 401s during startup.
 */
export const useUserId = (): string | null => useAuthStore((s) => s.user?.id ?? null);
