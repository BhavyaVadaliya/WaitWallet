import type { Session } from '@supabase/supabase-js';

type AuthCallback = (event: string, session: Session | null) => void;

const mockAuth = {
  getSession: jest.fn(),
  onAuthStateChange: jest.fn(),
  signOut: jest.fn(async () => ({ error: null })),
};

const mockFrom = jest.fn();

jest.mock('@/lib/supabase', () => ({
  getSupabase: () => ({ auth: mockAuth, from: mockFrom }),
}));

jest.mock('@/constants/config', () => ({
  isBackendConfigured: true,
}));

import { useAuthStore } from '../auth';

function fakeSession(id = 'user-1'): Session {
  return {
    access_token: 'token',
    refresh_token: 'refresh',
    expires_in: 3600,
    token_type: 'bearer',
    user: { id, email: 'a@b.test' },
  } as unknown as Session;
}

/** Captures the listener bootstrap() registers, so we can fire events. */
function captureAuthCallback(): AuthCallback {
  const call = mockAuth.onAuthStateChange.mock.calls.at(-1);
  if (!call) throw new Error('onAuthStateChange was never subscribed');
  return call[0] as AuthCallback;
}

const INITIAL = useAuthStore.getState();

beforeEach(() => {
  jest.clearAllMocks();

  useAuthStore.setState({
    ...INITIAL,
    status: 'loading',
    session: null,
    user: null,
    profile: null,
    initialised: false,
    recoveryMode: false,
    pendingRedirect: null,
  });

  mockAuth.getSession.mockResolvedValue({ data: { session: null }, error: null });
  mockAuth.onAuthStateChange.mockReturnValue({
    data: { subscription: { unsubscribe: jest.fn() } },
  });
  mockFrom.mockReturnValue({
    select: () => ({ eq: () => ({ maybeSingle: async () => ({ data: null, error: null }) }) }),
  });
});

describe('setSession', () => {
  it('marks the user signed in', () => {
    useAuthStore.getState().setSession(fakeSession());

    const state = useAuthStore.getState();
    expect(state.status).toBe('signedIn');
    expect(state.user?.id).toBe('user-1');
  });

  it('clears the profile when the session goes away', () => {
    useAuthStore.setState({ profile: { id: 'user-1' } as never });
    useAuthStore.getState().setSession(null);

    const state = useAuthStore.getState();
    expect(state.status).toBe('signedOut');
    expect(state.profile).toBeNull();
    expect(state.user).toBeNull();
  });
});

describe('bootstrap', () => {
  it('restores a persisted session', async () => {
    mockAuth.getSession.mockResolvedValue({ data: { session: fakeSession() }, error: null });

    await useAuthStore.getState().bootstrap();

    expect(useAuthStore.getState().status).toBe('signedIn');
    expect(useAuthStore.getState().initialised).toBe(true);
  });

  /**
   * A corrupt or unreadable session must land on the welcome screen,
   * not wedge the app on the splash with initialised: false.
   */
  it('settles as signed out when the stored session cannot be read', async () => {
    mockAuth.getSession.mockRejectedValue(new Error('keychain unavailable'));

    await useAuthStore.getState().bootstrap();

    const state = useAuthStore.getState();
    expect(state.status).toBe('signedOut');
    expect(state.initialised).toBe(true);
  });

  it('still initialises when getSession returns an error object', async () => {
    mockAuth.getSession.mockResolvedValue({
      data: { session: null },
      error: { message: 'bad refresh token' },
    });

    await useAuthStore.getState().bootstrap();
    expect(useAuthStore.getState().initialised).toBe(true);
  });

  it('returns an unsubscribe function', async () => {
    const unsubscribe = jest.fn();
    mockAuth.onAuthStateChange.mockReturnValue({ data: { subscription: { unsubscribe } } });

    const cleanup = await useAuthStore.getState().bootstrap();
    cleanup();

    expect(unsubscribe).toHaveBeenCalled();
  });
});

/**
 * Password recovery is the subtle one. Supabase signs the user IN to
 * deliver the reset link, so without the flag it is indistinguishable
 * from a normal sign-in and the router drops them on the feed — with
 * no way to ever set a new password.
 */
describe('password recovery', () => {
  it('raises recoveryMode on PASSWORD_RECOVERY', async () => {
    await useAuthStore.getState().bootstrap();

    captureAuthCallback()('PASSWORD_RECOVERY', fakeSession());

    const state = useAuthStore.getState();
    expect(state.recoveryMode).toBe(true);
    // The session is still applied — it is what authorises the change.
    expect(state.status).toBe('signedIn');
  });

  it('does not raise recoveryMode on an ordinary sign-in', async () => {
    await useAuthStore.getState().bootstrap();

    captureAuthCallback()('SIGNED_IN', fakeSession());

    expect(useAuthStore.getState().recoveryMode).toBe(false);
  });

  it('does not raise recoveryMode on a token refresh', async () => {
    await useAuthStore.getState().bootstrap();

    captureAuthCallback()('TOKEN_REFRESHED', fakeSession());

    expect(useAuthStore.getState().recoveryMode).toBe(false);
  });

  it('clears recoveryMode on sign out', async () => {
    useAuthStore.setState({ recoveryMode: true });

    await useAuthStore.getState().signOut();

    expect(useAuthStore.getState().recoveryMode).toBe(false);
  });
});

describe('pendingRedirect', () => {
  it('returns the stored destination and clears it', () => {
    useAuthStore.getState().setPendingRedirect('/groups/join/abc');

    expect(useAuthStore.getState().consumePendingRedirect()).toBe('/groups/join/abc');
    // Consumed exactly once, so a later navigation does not bounce back.
    expect(useAuthStore.getState().consumePendingRedirect()).toBeNull();
    expect(useAuthStore.getState().pendingRedirect).toBeNull();
  });

  it('returns null when nothing is pending', () => {
    expect(useAuthStore.getState().consumePendingRedirect()).toBeNull();
  });

  it('is dropped on sign out', async () => {
    useAuthStore.getState().setPendingRedirect('/groups/join/abc');

    await useAuthStore.getState().signOut();

    expect(useAuthStore.getState().pendingRedirect).toBeNull();
  });
});

describe('signOut', () => {
  it('clears every trace of the session', async () => {
    useAuthStore.setState({
      session: fakeSession(),
      user: { id: 'user-1' } as never,
      profile: { id: 'user-1' } as never,
      status: 'signedIn',
    });

    await useAuthStore.getState().signOut();

    const state = useAuthStore.getState();
    expect(state.session).toBeNull();
    expect(state.user).toBeNull();
    expect(state.profile).toBeNull();
    expect(state.status).toBe('signedOut');
  });

  it('still clears local state when the network call fails', async () => {
    mockAuth.signOut.mockRejectedValueOnce(new Error('offline'));
    useAuthStore.setState({ session: fakeSession(), status: 'signedIn' });

    await useAuthStore.getState().signOut();

    expect(useAuthStore.getState().status).toBe('signedOut');
  });
});
