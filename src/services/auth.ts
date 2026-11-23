import * as Linking from 'expo-linking';

import { getSupabase } from '@/lib/supabase';

/**
 * Authentication is email + password via Supabase Auth, which is free
 * and needs no third-party provider.
 *
 * Whether a confirmation email is required is a project setting in the
 * Supabase dashboard, not something the client controls. signUp()
 * therefore reports which case happened so the UI can either continue
 * straight into the app or send the user to the "check your inbox"
 * screen.
 */

export type SignUpOutcome =
  | { status: 'signedIn' }
  | { status: 'needsEmailConfirmation'; email: string };

export async function signUp(params: {
  email: string;
  password: string;
  username: string;
}): Promise<SignUpOutcome> {
  const { data, error } = await getSupabase().auth.signUp({
    email: params.email,
    password: params.password,
    options: {
      // Read by the handle_new_user() trigger to seed the profile.
      data: { username: params.username },
      emailRedirectTo: Linking.createURL('/(auth)/sign-in'),
    },
  });

  if (error) throw error;

  // A session means confirmation is switched off and we are already in.
  if (data.session) return { status: 'signedIn' };

  // If the user was auto-confirmed by database trigger or provider setting,
  // sign in immediately to skip the email wait screen.
  try {
    const { data: signInData, error: signInErr } = await getSupabase().auth.signInWithPassword({
      email: params.email,
      password: params.password,
    });

    if (!signInErr && signInData.session) {
      return { status: 'signedIn' };
    }
  } catch {
    // Fall back to confirmation screen if immediate sign-in is not permitted
  }

  return { status: 'needsEmailConfirmation', email: params.email };
}

export async function signIn(params: { email: string; password: string }): Promise<void> {
  const { error } = await getSupabase().auth.signInWithPassword({
    email: params.email,
    password: params.password,
  });

  if (error) throw error;
}

export async function signOut(): Promise<void> {
  const { error } = await getSupabase().auth.signOut();
  if (error) throw error;
}

/**
 * Sends a password reset email.
 *
 * Note the deliberate lack of a "no account with that email" error:
 * Supabase does not reveal whether an address is registered, and
 * neither should the UI, because that turns the form into an account
 * enumeration oracle.
 */
export async function requestPasswordReset(email: string): Promise<void> {
  const { error } = await getSupabase().auth.resetPasswordForEmail(email, {
    redirectTo: Linking.createURL('/(auth)/reset-password'),
  });

  if (error) throw error;
}

export async function updatePassword(newPassword: string): Promise<void> {
  const { error } = await getSupabase().auth.updateUser({ password: newPassword });
  if (error) throw error;
}

export async function resendConfirmationEmail(email: string): Promise<void> {
  const { error } = await getSupabase().auth.resend({
    type: 'signup',
    email,
    options: { emailRedirectTo: Linking.createURL('/(auth)/sign-in') },
  });

  if (error) throw error;
}

/** True when the signed-in user has confirmed their email address. */
export async function isEmailConfirmed(): Promise<boolean> {
  const { data } = await getSupabase().auth.getUser();
  return Boolean(data.user?.email_confirmed_at ?? data.user?.confirmed_at);
}
