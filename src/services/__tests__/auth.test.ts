const mockAuth = {
  signUp: jest.fn(),
  signInWithPassword: jest.fn(),
  signOut: jest.fn(),
  resetPasswordForEmail: jest.fn(),
  updateUser: jest.fn(),
  resend: jest.fn(),
  getUser: jest.fn(),
};

jest.mock('@/lib/supabase', () => ({
  getSupabase: () => ({ auth: mockAuth }),
}));

jest.mock('expo-linking', () => ({
  createURL: (path: string) => `waitwallet://${path}`,
}));

import {
  isEmailConfirmed,
  requestPasswordReset,
  resendConfirmationEmail,
  signIn,
  signOut,
  signUp,
  updatePassword,
} from '../auth';

beforeEach(() => {
  jest.clearAllMocks();
  mockAuth.signUp.mockResolvedValue({ data: { session: null, user: {} }, error: null });
  mockAuth.signInWithPassword.mockResolvedValue({ data: {}, error: null });
  mockAuth.signOut.mockResolvedValue({ error: null });
  mockAuth.resetPasswordForEmail.mockResolvedValue({ error: null });
  mockAuth.updateUser.mockResolvedValue({ error: null });
  mockAuth.resend.mockResolvedValue({ error: null });
  mockAuth.getUser.mockResolvedValue({ data: { user: null } });
});

describe('signUp', () => {
  it('reports that confirmation is needed when no session comes back', async () => {
    const result = await signUp({
      email: 'ada@example.com',
      password: 'correct-horse-9',
      username: 'ada',
    });

    expect(result).toEqual({ status: 'needsEmailConfirmation', email: 'ada@example.com' });
  });

  /**
   * With email confirmation switched off in the Supabase dashboard,
   * sign-up returns a session and the user is already in. Both outcomes
   * are legitimate, which is why signUp reports which happened rather
   * than assuming.
   */
  it('reports an immediate sign-in when a session comes back', async () => {
    mockAuth.signUp.mockResolvedValue({
      data: { session: { access_token: 't' }, user: {} },
      error: null,
    });

    await expect(
      signUp({ email: 'ada@example.com', password: 'correct-horse-9', username: 'ada' }),
    ).resolves.toEqual({ status: 'signedIn' });
  });

  it('passes the username through for the profile trigger to read', async () => {
    await signUp({ email: 'ada@example.com', password: 'correct-horse-9', username: 'ada' });

    const options = mockAuth.signUp.mock.calls[0][0].options;
    expect(options.data).toEqual({ username: 'ada' });
  });

  it('propagates a duplicate-account error rather than pretending to succeed', async () => {
    mockAuth.signUp.mockResolvedValue({
      data: {},
      error: { message: 'User already registered' },
    });

    await expect(
      signUp({ email: 'ada@example.com', password: 'correct-horse-9', username: 'ada' }),
    ).rejects.toMatchObject({ message: 'User already registered' });
  });
});

describe('signIn', () => {
  it('calls Supabase with the credentials', async () => {
    await signIn({ email: 'ada@example.com', password: 'secret' });

    expect(mockAuth.signInWithPassword).toHaveBeenCalledWith({
      email: 'ada@example.com',
      password: 'secret',
    });
  });

  it('throws on bad credentials', async () => {
    mockAuth.signInWithPassword.mockResolvedValue({
      data: {},
      error: { message: 'Invalid login credentials' },
    });

    await expect(signIn({ email: 'a@b.com', password: 'wrong' })).rejects.toMatchObject({
      message: 'Invalid login credentials',
    });
  });
});

describe('requestPasswordReset', () => {
  /**
   * Regression guard. This originally pointed at the sign-in screen,
   * which meant the reset link signed the user in and dropped them in
   * the app with no way to choose a new password — recovery was broken
   * end to end.
   */
  it('sends the user to the reset screen, not sign-in', async () => {
    await requestPasswordReset('ada@example.com');

    const [email, options] = mockAuth.resetPasswordForEmail.mock.calls[0];
    expect(email).toBe('ada@example.com');
    expect(options.redirectTo).toContain('reset-password');
    expect(options.redirectTo).not.toContain('sign-in');
  });

  it('throws when Supabase refuses', async () => {
    mockAuth.resetPasswordForEmail.mockResolvedValue({
      error: { message: 'rate limit exceeded' },
    });

    await expect(requestPasswordReset('ada@example.com')).rejects.toMatchObject({
      message: 'rate limit exceeded',
    });
  });
});

describe('updatePassword', () => {
  it('updates the password on the current session', async () => {
    await updatePassword('a-much-better-password-1');

    expect(mockAuth.updateUser).toHaveBeenCalledWith({ password: 'a-much-better-password-1' });
  });

  it('throws when the recovery session has expired', async () => {
    mockAuth.updateUser.mockResolvedValue({ error: { message: 'Auth session missing!' } });

    await expect(updatePassword('whatever-123')).rejects.toMatchObject({
      message: 'Auth session missing!',
    });
  });
});

describe('resendConfirmationEmail', () => {
  it('resends a signup confirmation', async () => {
    await resendConfirmationEmail('ada@example.com');

    expect(mockAuth.resend).toHaveBeenCalledWith(
      expect.objectContaining({ type: 'signup', email: 'ada@example.com' }),
    );
  });
});

describe('isEmailConfirmed', () => {
  it('is false with no user', async () => {
    await expect(isEmailConfirmed()).resolves.toBe(false);
  });

  it('is true once the address is confirmed', async () => {
    mockAuth.getUser.mockResolvedValue({
      data: { user: { email_confirmed_at: '2026-01-01T00:00:00Z' } },
    });

    await expect(isEmailConfirmed()).resolves.toBe(true);
  });

  it('is false while the address is unconfirmed', async () => {
    mockAuth.getUser.mockResolvedValue({ data: { user: { email_confirmed_at: null } } });

    await expect(isEmailConfirmed()).resolves.toBe(false);
  });
});

describe('signOut', () => {
  it('throws when Supabase reports a failure', async () => {
    mockAuth.signOut.mockResolvedValue({ error: { message: 'network' } });

    await expect(signOut()).rejects.toMatchObject({ message: 'network' });
  });
});
