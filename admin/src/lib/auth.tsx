import { createContext, useContext, useEffect, useMemo, useState, type ReactNode } from 'react';
import type { Session } from '@supabase/supabase-js';

import type { AppRole } from '@shared/types/database';
import { supabase } from './supabase';

type AuthState = {
  session: Session | null;
  roles: AppRole[];
  loading: boolean;
  /** True only after the SERVER confirmed a staff role for this user. */
  isStaff: boolean;
  isSuperAdmin: boolean;
  isModerator: boolean;
  isAnalyst: boolean;
  signOut: () => Promise<void>;
};

const AuthContext = createContext<AuthState | null>(null);

export function AuthProvider({ children }: { children: ReactNode }) {
  const [session, setSession] = useState<Session | null>(null);
  const [roles, setRoles] = useState<AppRole[]>([]);
  const [loading, setLoading] = useState(true);

  /**
   * Roles are read from the database, never from the JWT or from
   * anything the client could fabricate. The user_roles table is
   * readable only for your own rows (or by an admin), and it has no
   * INSERT policy at all, so this list cannot be self-granted.
   *
   * Hiding a nav item is cosmetic. The real protection is that every
   * privileged query is refused by RLS for a non-admin, which is why
   * the dashboard is safe even if someone edits this state in devtools.
   */
  const loadRoles = async (userId: string | undefined) => {
    if (!userId) {
      setRoles([]);
      return;
    }

    const { data, error } = await supabase.from('user_roles').select('role').eq('user_id', userId);

    if (error) {
      setRoles([]);
      return;
    }

    setRoles((data ?? []).map((row) => row.role));
  };

  useEffect(() => {
    let active = true;

    supabase.auth
      .getSession()
      .then(async ({ data }) => {
        if (!active) return;
        setSession(data.session);
        await loadRoles(data.session?.user.id);
      })
      .finally(() => {
        if (active) setLoading(false);
      });

    const { data: subscription } = supabase.auth.onAuthStateChange((_event, next) => {
      setSession(next);
      void loadRoles(next?.user.id);
    });

    return () => {
      active = false;
      subscription.subscription.unsubscribe();
    };
  }, []);

  const value = useMemo<AuthState>(
    () => ({
      session,
      roles,
      loading,
      isStaff: roles.length > 0,
      isSuperAdmin: roles.includes('super_admin'),
      isModerator: roles.includes('super_admin') || roles.includes('moderator'),
      isAnalyst: roles.length > 0,
      signOut: async () => {
        await supabase.auth.signOut();
        setRoles([]);
      },
    }),
    [session, roles, loading],
  );

  return <AuthContext.Provider value={value}>{children}</AuthContext.Provider>;
}

export function useAuth(): AuthState {
  const context = useContext(AuthContext);
  if (!context) throw new Error('useAuth must be used inside <AuthProvider>');
  return context;
}
