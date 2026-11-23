#!/usr/bin/env node
/**
 * WaitWallet · end-to-end authentication against a REAL Supabase project
 * =====================================================================
 * This is the one thing the other two harnesses cannot do.
 *
 *   rls-local.mjs   real Postgres, shimmed auth  → policies
 *   rls-check.mjs   real Supabase               → policies + permissions
 *   auth-flow.mjs   real Supabase               → THE AUTH FLOW ITSELF
 *
 * It drives GoTrue exactly as the app does: real sign-ups, real JWTs,
 * real refresh tokens, real password changes, real deletion. Nothing
 * here is mocked.
 *
 * WHAT IT COVERS
 *   1.  Sign-up creates an account and a profile (via the trigger).
 *   2.  The username from sign-up metadata reaches the profile.
 *   3.  Duplicate email is rejected.
 *   4.  Sign-in with the wrong password fails.
 *   5.  Sign-in with the right password yields a session.
 *   6.  The session carries the correct user id into the database.
 *   7.  A session can be restored from its refresh token (persistence).
 *   8.  Sign-out invalidates the local session.
 *   9.  Password reset for an unknown address does not leak existence.
 *   10. Changing the password works, and the old one then fails.
 *   11. Account deletion removes the profile and the ability to sign in.
 *   12. Deletion cascades: the user's requests go with them.
 *
 * RUN IT AGAINST A DISPOSABLE PROJECT ONLY. It creates and deletes
 * users. Never point it at production.
 *
 *   # Local stack (needs Docker)
 *   supabase start
 *   SUPABASE_URL=http://127.0.0.1:54321 \
 *   SUPABASE_ANON_KEY=<anon> \
 *   SUPABASE_SERVICE_ROLE_KEY=<service_role> \
 *   npm run test:auth
 *
 *   # Hosted throwaway project
 *   ALLOW_REMOTE=1 SUPABASE_URL=... SUPABASE_ANON_KEY=... \
 *   SUPABASE_SERVICE_ROLE_KEY=... npm run test:auth
 *
 * The service-role key is used ONLY to create confirmed test users and
 * to clean up afterwards — the app itself never sees it.
 */

import { createClient } from '@supabase/supabase-js';

const URL = process.env.SUPABASE_URL;
const ANON = process.env.SUPABASE_ANON_KEY;
const SERVICE = process.env.SUPABASE_SERVICE_ROLE_KEY;

if (!URL || !ANON || !SERVICE) {
  console.error(
    '\nMissing environment.\n\n' +
      '  SUPABASE_URL\n  SUPABASE_ANON_KEY\n  SUPABASE_SERVICE_ROLE_KEY\n\n' +
      'See docs/SETUP.md. For the database rules alone (no project needed)\n' +
      'run `npm run test:rls` instead.\n',
  );
  process.exit(2);
}

if (/\.supabase\.co/.test(URL) && !process.env.ALLOW_REMOTE) {
  console.error(
    '\nRefusing to run against a hosted project: this script creates and\n' +
      'deletes users. Set ALLOW_REMOTE=1 if the project is disposable.\n',
  );
  process.exit(2);
}

const admin = createClient(URL, SERVICE, { auth: { persistSession: false } });

let passed = 0;
let failed = 0;
const failures = [];
const createdUsers = [];

const green = (s) => `\u001b[32m${s}\u001b[0m`;
const red = (s) => `\u001b[31m${s}\u001b[0m`;
const dim = (s) => `\u001b[90m${s}\u001b[0m`;

function ok(name, detail) {
  passed += 1;
  console.log(`  ${green('PASS')} ${name}${detail ? dim(` — ${detail}`) : ''}`);
}

function bad(name, detail) {
  failed += 1;
  failures.push({ name, detail });
  console.log(`  ${red('FAIL')} ${name}`);
  if (detail) console.log(`       ${detail}`);
}

function check(name, condition, detail) {
  if (condition) ok(name, detail);
  else bad(name, detail);
}

let skipped = 0;
const skips = [];

/**
 * Neither pass nor fail: something outside the code under test stopped
 * the check running. Tracked separately so it can never be mistaken
 * for a pass.
 */
function skip(name, why) {
  skipped += 1;
  skips.push({ name, why });
  console.log(`  ${dim('SKIP')} ${name}${dim(` - ${why}`)}`);
}

function section(title) {
  console.log(`\n${title}`);
}

/** A fresh anon client, i.e. a fresh "device". */
function newClient() {
  return createClient(URL, ANON, {
    auth: { persistSession: false, autoRefreshToken: false },
  });
}

const stamp = `${Date.now()}-${Math.random().toString(36).slice(2, 7)}`;

/**
 * GoTrue validates the domain and rejects reserved TLDs such as
 * `.test`, so the throwaway addresses need a domain it will accept.
 * Override with TEST_EMAIL_DOMAIN if your project restricts sign-ups
 * to an allow-list.
 */
const EMAIL_DOMAIN = process.env.TEST_EMAIL_DOMAIN || 'example.com';
const email = `ww-auth-${stamp}@${EMAIL_DOMAIN}`;
const username = `ww${stamp.replace(/[^a-z0-9]/gi, '').slice(-12)}`;
const password = 'correct-horse-battery-9';
const newPassword = 'an-entirely-different-1';

async function main() {
  console.log('\nWaitWallet · real Supabase authentication flow\n');
  console.log(dim(`  project: ${URL}`));
  console.log(dim(`  account: ${email}\n`));

  // ------------------------------------------------------------------
  section('Sign-up');
  // ------------------------------------------------------------------
  const { data: signUpData, error: signUpError } = await newClient().auth.signUp({
    email,
    password,
    options: { data: { username } },
  });

  let userId = signUpData?.user?.id;
  let signUpWorked = false;

  if (!signUpError) {
    signUpWorked = true;
    ok('sign-up succeeds', `user ${userId?.slice(0, 8)}`);

    const confirmationRequired = !signUpData.session;
    console.log(
      dim(`  (email confirmation is ${confirmationRequired ? 'ON' : 'OFF'} for this project)`),
    );

    if (confirmationRequired && userId) {
      const { error } = await admin.auth.admin.updateUserById(userId, { email_confirm: true });
      check('the address can be confirmed', !error, error?.message);
    }
  } else if (/rate limit/i.test(signUpError.message)) {
    /**
     * Supabase's free tier allows only a few confirmation emails per
     * hour, and public sign-up sends one. That is a project quota, not
     * a defect in the app, so record it as unverified and create the
     * account through the admin API (which sends no mail) so the rest
     * of the flow still runs.
     *
     * Turning "Confirm email" off for a test project takes the mailer
     * out of the path and makes this check runnable.
     */
    skip('sign-up via the public API', `project quota: ${signUpError.message}`);

    const { data: made, error: adminError } = await admin.auth.admin.createUser({
      email,
      password,
      email_confirm: true,
      user_metadata: { username },
    });

    if (adminError) {
      bad('a test account could be created at all', adminError.message);
      return;
    }
    userId = made.user.id;
    ok('account created via the admin API instead', `user ${userId.slice(0, 8)}`);
  } else {
    bad('sign-up succeeds', signUpError.message);
    return;
  }

  if (userId) createdUsers.push(userId);

  // handle_new_user() runs on insert into auth.users.
  await new Promise((r) => setTimeout(r, 600));

  const { data: profile, error: profileError } = await admin
    .from('profiles')
    .select('id, username, onboarding_done')
    .eq('id', userId)
    .maybeSingle();

  check(
    'a profile is created automatically',
    Boolean(profile) && !profileError,
    profileError?.message,
  );
  check(
    'the username from sign-up metadata reaches the profile',
    profile?.username?.toLowerCase() === username.toLowerCase(),
    `expected ${username}, got ${profile?.username}`,
  );
  check('the new account has not completed onboarding', profile?.onboarding_done === false);

  const { data: prefs } = await admin
    .from('user_preferences')
    .select('user_id')
    .eq('user_id', userId)
    .maybeSingle();
  check('preferences are seeded', Boolean(prefs));

  const { data: notifPrefs } = await admin
    .from('notification_preferences')
    .select('user_id')
    .eq('user_id', userId)
    .maybeSingle();
  check('notification preferences are seeded', Boolean(notifPrefs));

  if (signUpWorked) {
    const before = (await admin.auth.admin.listUsers()).data?.users?.length ?? 0;
    await newClient().auth.signUp({ email, password });
    const after = (await admin.auth.admin.listUsers()).data?.users?.length ?? 0;
    check(
      'signing up again with the same email does not create a second account',
      after === before,
      `users before ${before}, after ${after}`,
    );
  } else {
    skip('duplicate email is rejected', 'needs the public sign-up path');
  }

  // ------------------------------------------------------------------
  section('Sign-in');
  // ------------------------------------------------------------------
  const wrong = await newClient().auth.signInWithPassword({ email, password: 'not-the-password' });
  check('the wrong password is rejected', Boolean(wrong.error), wrong.error?.message);

  const client = newClient();
  const { data: signInData, error: signInError } = await client.auth.signInWithPassword({
    email,
    password,
  });

  check(
    'the right password yields a session',
    Boolean(signInData?.session) && !signInError,
    signInError?.message,
  );
  check('the session carries an access token', Boolean(signInData?.session?.access_token));
  check('the session carries a refresh token', Boolean(signInData?.session?.refresh_token));

  // The JWT must actually authorise this user against the database.
  const { data: ownProfile, error: ownError } = await client
    .from('profiles')
    .select('id, username')
    .eq('id', userId)
    .maybeSingle();

  check(
    'the session authenticates against the database as the right user',
    ownProfile?.id === userId,
    ownError?.message,
  );

  // ------------------------------------------------------------------
  section('Session persistence');
  // ------------------------------------------------------------------
  const refreshToken = signInData?.session?.refresh_token;

  // This is what the app does on cold start: restore from the token
  // held in SecureStore rather than asking for the password again.
  const restored = newClient();
  const { data: refreshed, error: refreshError } = await restored.auth.refreshSession({
    refresh_token: refreshToken,
  });

  check(
    'a session can be restored from its refresh token',
    Boolean(refreshed?.session?.access_token) && !refreshError,
    refreshError?.message,
  );
  check('the restored session belongs to the same user', refreshed?.session?.user?.id === userId);

  const { error: restoredQueryError } = await restored
    .from('profiles')
    .select('id')
    .eq('id', userId)
    .maybeSingle();
  check(
    'the restored session can query the database',
    !restoredQueryError,
    restoredQueryError?.message,
  );

  // ------------------------------------------------------------------
  section('Sign-out');
  // ------------------------------------------------------------------
  const { error: signOutError } = await client.auth.signOut();
  check('sign-out succeeds', !signOutError, signOutError?.message);

  const { data: afterSignOut } = await client.auth.getSession();
  check('no session remains after sign-out', !afterSignOut?.session);

  // ------------------------------------------------------------------
  section('Password recovery');
  // ------------------------------------------------------------------
  const unknown = await newClient().auth.resetPasswordForEmail(
    `definitely-not-registered-${stamp}@${EMAIL_DOMAIN}`,
  );
  check(
    'a reset for an unknown address does not reveal that it is unknown',
    !unknown.error,
    'no error returned, which is what prevents account enumeration',
  );

  const { error: resetError } = await newClient().auth.resetPasswordForEmail(email);
  if (resetError && /rate limit/i.test(resetError.message)) {
    // Same project quota as sign-up: requesting a reset sends mail.
    skip('a reset can be requested for a real address', `project quota: ${resetError.message}`);
  } else {
    check('a reset can be requested for a real address', !resetError, resetError?.message);
  }
  console.log(dim('  (the emailed link cannot be followed here; the change is exercised below)'));

  // Changing the password on an authenticated session is exactly what
  // the reset screen does once the recovery link has signed the user in.
  const changer = newClient();
  await changer.auth.signInWithPassword({ email, password });
  const { error: updateError } = await changer.auth.updateUser({ password: newPassword });
  check('the password can be changed on an active session', !updateError, updateError?.message);

  const oldAttempt = await newClient().auth.signInWithPassword({ email, password });
  check('the old password no longer works', Boolean(oldAttempt.error), oldAttempt.error?.message);

  const newAttempt = await newClient().auth.signInWithPassword({ email, password: newPassword });
  check('the new password works', Boolean(newAttempt.data?.session), newAttempt.error?.message);

  // ------------------------------------------------------------------
  section('Account deletion');
  // ------------------------------------------------------------------
  const doomed = newClient();
  await doomed.auth.signInWithPassword({ email, password: newPassword });

  // Leave something behind, so the cascade is observable.
  const { data: leftBehind } = await doomed
    .from('purchase_requests')
    .insert({
      author_id: userId,
      title: 'Will be deleted with the account',
      price: 10,
      currency: 'USD',
      reason: 'Checking that deletion cascades.',
      closes_at: new Date(Date.now() + 86_400_000).toISOString(),
    })
    .select('id')
    .single();

  check('the user can create a request before deleting', Boolean(leftBehind?.id));

  /**
   * Own a group before deleting. This is the case that hid bug 6
   * (migration 0020): the owner-protection trigger fired on the
   * cascade from profiles -> groups -> group_members and aborted the
   * deletion, so anyone who owned a group was stuck with their
   * account. The original test used a user who owned nothing, which
   * is precisely why it passed.
   */
  const { data: ownedGroup, error: groupError } = await doomed.rpc('create_group', {
    p_name: 'Group owned by a departing user',
    p_is_private: true,
  });
  check('the user can own a group before deleting', Boolean(ownedGroup?.id), groupError?.message);

  const { error: deleteError } = await doomed.rpc('delete_account');
  check('delete_account() succeeds for the signed-in user', !deleteError, deleteError?.message);

  await new Promise((r) => setTimeout(r, 600));

  const { data: goneProfile } = await admin
    .from('profiles')
    .select('id')
    .eq('id', userId)
    .maybeSingle();
  check('the profile is gone', !goneProfile);

  if (leftBehind?.id) {
    const { data: goneRequest } = await admin
      .from('purchase_requests')
      .select('id')
      .eq('id', leftBehind.id)
      .maybeSingle();
    check('their purchase requests are gone too (cascade)', !goneRequest);
  }

  if (ownedGroup?.id) {
    const { data: goneGroup } = await admin
      .from('groups')
      .select('id')
      .eq('id', ownedGroup.id)
      .maybeSingle();
    check('a group they OWNED is gone too (the 0020 regression)', !goneGroup);
  }

  const afterDelete = await newClient().auth.signInWithPassword({
    email,
    password: newPassword,
  });
  check(
    'the deleted account can no longer sign in',
    Boolean(afterDelete.error),
    afterDelete.error?.message,
  );

  // ------------------------------------------------------------------
  section('Cleanup');
  // ------------------------------------------------------------------
  let removed = 0;
  for (const id of createdUsers) {
    const { error } = await admin.auth.admin.deleteUser(id);
    if (!error) removed += 1;
  }
  ok(
    'test users removed',
    `${removed} of ${createdUsers.length} (deletion may have taken them already)`,
  );
}

try {
  await main();
} catch (error) {
  bad('the run completed', error.message);
}

console.log(`\n${passed} passed, ${failed} failed, ${skipped} skipped\n`);

if (skipped > 0) {
  console.log('Skipped (not verified here):');
  for (const s of skips) console.log(`  - ${s.name}`);
  console.log('');
}

if (failed > 0) {
  console.log('Failures:');
  for (const f of failures) console.log(`  - ${f.name}\n      ${f.detail ?? ''}`);
  console.log('');
}

process.exitCode = failed === 0 ? 0 : 1;
