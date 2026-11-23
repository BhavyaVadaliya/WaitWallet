import { useState } from 'react';

import { Banner } from '@/components/ui';
import { useAuth } from '@/lib/auth';
import { configurationError, isConfigured, supabase } from '@/lib/supabase';

export function Login() {
  const { session, isStaff, loading, signOut } = useAuth();

  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  const submit = async (event: React.FormEvent) => {
    event.preventDefault();
    setError(null);
    setBusy(true);

    const { error: signInError } = await supabase.auth.signInWithPassword({ email, password });
    if (signInError) setError(signInError.message);

    setBusy(false);
  };

  /**
   * Signed in, but without a staff role.
   *
   * The message is deliberate: the sign-in itself succeeded, so saying
   * "wrong password" would be a lie. Roles are checked against the
   * database, and every admin query is refused by RLS regardless of
   * what this screen shows.
   */
  if (session && !isStaff && !loading) {
    return (
      <div className="login-shell">
        <div className="login-card">
          <div className="login-head">
            <div className="mark">🔒</div>
            <h2>No admin access</h2>
          </div>
          <p style={{ color: 'var(--text-secondary)', fontSize: 14 }}>
            You are signed in as <strong>{session.user.email}</strong>, but this account has no
            staff role. Ask a super admin to grant you one.
          </p>
          <button
            className="btn outline"
            style={{ width: '100%', marginTop: 16 }}
            onClick={() => void signOut()}
          >
            Sign out
          </button>
        </div>
      </div>
    );
  }

  return (
    <div className="login-shell">
      <div className="login-card">
        <div className="login-head">
          <div className="mark">💚</div>
          <h2>WaitWallet Admin</h2>
          <div style={{ color: 'var(--text-secondary)', fontSize: 13, marginTop: 4 }}>
            Staff access only
          </div>
        </div>

        {!isConfigured ? (
          <Banner tone="danger" title="Not configured">
            {configurationError}
          </Banner>
        ) : null}

        {error ? (
          <Banner tone="danger" title="Could not sign in">
            {error}
          </Banner>
        ) : null}

        <form onSubmit={submit}>
          <div className="field">
            <label htmlFor="email">Email</label>
            <input
              id="email"
              className="input"
              type="email"
              autoComplete="username"
              required
              value={email}
              onChange={(event) => setEmail(event.target.value)}
            />
          </div>

          <div className="field">
            <label htmlFor="password">Password</label>
            <input
              id="password"
              className="input"
              type="password"
              autoComplete="current-password"
              required
              value={password}
              onChange={(event) => setPassword(event.target.value)}
            />
          </div>

          <button
            className="btn"
            type="submit"
            style={{ width: '100%' }}
            disabled={busy || !isConfigured}
          >
            {busy ? 'Signing in…' : 'Sign in'}
          </button>
        </form>

        <p style={{ fontSize: 12, color: 'var(--text-tertiary)', marginTop: 18, marginBottom: 0 }}>
          Access is decided by the database, not by this page. A non-staff account can sign in here
          but every admin query will be refused.
        </p>
      </div>
    </div>
  );
}
