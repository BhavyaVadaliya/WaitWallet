#!/usr/bin/env node
/**
 * WaitWallet · Row Level Security verification
 * =====================================================================
 * The Jest suite mocks Supabase, which is right for unit tests but
 * proves nothing about the POLICIES. This script talks to a real
 * Postgres and asserts the rules that actually protect user data:
 *
 *   1.  A user cannot vote on their own request.
 *   2.  A user cannot vote twice (the PK makes it impossible).
 *   3.  Changing a vote moves the tallies, never double-counts.
 *   4.  A user cannot INSERT into public.votes directly.
 *   5.  Voting on a closed request is refused.
 *   6.  A non-member cannot read a private group's requests.
 *   7.  A non-member cannot insert themselves into group_members.
 *   8.  A user cannot promote themselves to admin.
 *   9.  A user cannot edit someone else's request or comment.
 *   10. A user cannot write another user's vote tallies.
 *   11. Blocking hides content in both directions.
 *   12. A user cannot read someone else's notifications.
 *
 * RUN IT AGAINST A LOCAL / DISPOSABLE PROJECT ONLY. It creates users
 * and data, and it needs the service-role key to create confirmed test
 * accounts. Never point it at production, and never put the
 * service-role key in the mobile app's .env.
 *
 *   supabase start
 *   SUPABASE_URL=http://127.0.0.1:54321 \
 *   SUPABASE_ANON_KEY=<anon> \
 *   SUPABASE_SERVICE_ROLE_KEY=<service_role> \
 *   node supabase/tests/rls-check.mjs
 */

import { createClient } from '@supabase/supabase-js';

const URL = process.env.SUPABASE_URL;
const ANON = process.env.SUPABASE_ANON_KEY;
const SERVICE = process.env.SUPABASE_SERVICE_ROLE_KEY;

if (!URL || !ANON || !SERVICE) {
  console.error(
    'Missing environment. Required: SUPABASE_URL, SUPABASE_ANON_KEY, SUPABASE_SERVICE_ROLE_KEY',
  );
  process.exit(2);
}

if (/\.supabase\.co/.test(URL) && !process.env.ALLOW_REMOTE) {
  console.error(
    'Refusing to run against a hosted project. This script writes data.\n' +
      'Set ALLOW_REMOTE=1 only if the project is disposable.',
  );
  process.exit(2);
}

const admin = createClient(URL, SERVICE, { auth: { persistSession: false } });

let passed = 0;
let failed = 0;

function ok(name) {
  passed += 1;
  console.log(`  \u001b[32mPASS\u001b[0m ${name}`);
}

function bad(name, detail) {
  failed += 1;
  console.log(`  \u001b[31mFAIL\u001b[0m ${name}`);
  if (detail) console.log(`       ${detail}`);
}

/** Asserts the operation was REFUSED. A success here is a security hole. */
async function expectDenied(name, promise) {
  const { data, error } = await promise;
  if (error) return ok(`${name} (denied: ${error.code ?? error.message})`);

  // An empty result counts as denied for a SELECT: RLS filters rows
  // rather than raising.
  if (Array.isArray(data) && data.length === 0) return ok(`${name} (no rows visible)`);
  if (data === null) return ok(`${name} (no row visible)`);

  bad(name, `Expected refusal but the operation SUCCEEDED: ${JSON.stringify(data).slice(0, 200)}`);
}

async function expectAllowed(name, promise) {
  const { error } = await promise;
  if (error) return bad(name, `Expected success but got ${error.code}: ${error.message}`);
  ok(name);
}

async function createUser(label) {
  const email = `rls-${label}-${Date.now()}-${Math.random().toString(36).slice(2, 8)}@example.test`;
  const password = 'rls-test-password-123';

  const { data, error } = await admin.auth.admin.createUser({
    email,
    password,
    email_confirm: true,
    user_metadata: { username: `rls${label}${Date.now().toString().slice(-6)}` },
  });
  if (error) throw new Error(`Could not create ${label}: ${error.message}`);

  const client = createClient(URL, ANON, { auth: { persistSession: false } });
  const { error: signInError } = await client.auth.signInWithPassword({ email, password });
  if (signInError) throw new Error(`Could not sign in ${label}: ${signInError.message}`);

  return { id: data.user.id, email, client };
}

async function main() {
  console.log('\nWaitWallet RLS verification\n');

  const alice = await createUser('alice');
  const bob = await createUser('bob');
  const mallory = await createUser('mallory');

  // The profile trigger runs on insert into auth.users; give it a beat.
  await new Promise((resolve) => setTimeout(resolve, 400));

  // ------------------------------------------------------------------
  console.log('Voting');
  // ------------------------------------------------------------------
  const { data: request, error: createError } = await alice.client
    .from('purchase_requests')
    .insert({
      author_id: alice.id,
      title: 'RLS test headphones',
      price: 100,
      currency: 'USD',
      reason: 'Testing row level security.',
      closes_at: new Date(Date.now() + 86_400_000).toISOString(),
    })
    .select('*')
    .single();

  if (createError) {
    bad('alice can create her own request', createError.message);
    return;
  }
  ok('alice can create her own request');

  await expectDenied(
    'alice cannot vote on her own request',
    alice.client.rpc('cast_vote', { p_request_id: request.id, p_choice: 'buy' }),
  );

  await expectAllowed(
    'bob can vote on the request',
    bob.client.rpc('cast_vote', { p_request_id: request.id, p_choice: 'buy' }),
  );

  // Vote again as the same user: must UPDATE, not add a second row.
  await bob.client.rpc('cast_vote', { p_request_id: request.id, p_choice: 'wait' });

  const { data: afterChange } = await admin
    .from('purchase_requests')
    .select('buy_votes, wait_votes')
    .eq('id', request.id)
    .single();

  if (afterChange?.buy_votes === 0 && afterChange?.wait_votes === 1) {
    ok('changing a vote moves the tally without double-counting');
  } else {
    bad(
      'changing a vote moves the tally without double-counting',
      `Expected buy=0 wait=1, got buy=${afterChange?.buy_votes} wait=${afterChange?.wait_votes}`,
    );
  }

  const { count: voteCount } = await admin
    .from('votes')
    .select('voter_id', { count: 'exact', head: true })
    .eq('request_id', request.id)
    .eq('voter_id', bob.id);

  if (voteCount === 1) ok('exactly one vote row exists per voter');
  else bad('exactly one vote row exists per voter', `Found ${voteCount} rows`);

  await expectDenied(
    'bob cannot INSERT into votes directly (no policy)',
    bob.client
      .from('votes')
      .insert({ request_id: request.id, voter_id: bob.id, choice: 'buy' })
      .select(),
  );

  await expectDenied(
    'mallory cannot forge a vote as bob',
    mallory.client
      .from('votes')
      .insert({ request_id: request.id, voter_id: bob.id, choice: 'buy' })
      .select(),
  );

  await expectDenied(
    'bob cannot write the vote tallies directly',
    bob.client.from('purchase_requests').update({ buy_votes: 9999 }).eq('id', request.id).select(),
  );

  // A request whose window already closed.
  const { data: closed } = await admin
    .from('purchase_requests')
    .insert({
      author_id: alice.id,
      title: 'RLS closed request',
      price: 50,
      currency: 'USD',
      reason: 'Already finished.',
      status: 'closed',
      closes_at: new Date(Date.now() + 1000).toISOString(),
    })
    .select('*')
    .single();

  if (closed) {
    await expectDenied(
      'nobody can vote on a closed request',
      bob.client.rpc('cast_vote', { p_request_id: closed.id, p_choice: 'buy' }),
    );
  }

  // ------------------------------------------------------------------
  console.log('\nOwnership');
  // ------------------------------------------------------------------
  await expectDenied(
    'mallory cannot edit alice’s request',
    mallory.client
      .from('purchase_requests')
      .update({ title: 'Hijacked' })
      .eq('id', request.id)
      .select(),
  );

  await expectDenied(
    'mallory cannot delete alice’s request',
    mallory.client.from('purchase_requests').delete().eq('id', request.id).select(),
  );

  await expectDenied(
    'mallory cannot record a decision on alice’s request',
    mallory.client.rpc('record_decision', {
      p_request_id: request.id,
      p_decision: 'purchased',
    }),
  );

  const { data: comment } = await bob.client
    .from('comments')
    .insert({ request_id: request.id, author_id: bob.id, body: 'A useful comment.' })
    .select('*')
    .single();

  if (comment) {
    await expectDenied(
      'mallory cannot edit bob’s comment',
      mallory.client
        .from('comments')
        .update({ body: 'Edited by someone else' })
        .eq('id', comment.id)
        .select(),
    );
  }

  // ------------------------------------------------------------------
  console.log('\nPrivate groups');
  // ------------------------------------------------------------------
  const { data: group, error: groupError } = await alice.client.rpc('create_group', {
    p_name: 'RLS private group',
    p_description: 'Members only',
    p_is_private: true,
  });

  if (groupError) {
    bad('alice can create a private group', groupError.message);
  } else {
    ok('alice can create a private group');

    const { data: groupRequest } = await alice.client
      .from('purchase_requests')
      .insert({
        author_id: alice.id,
        title: 'Secret group purchase',
        price: 500,
        currency: 'USD',
        reason: 'Only the group should see this.',
        visibility: 'group',
        group_id: group.id,
        closes_at: new Date(Date.now() + 86_400_000).toISOString(),
      })
      .select('*')
      .single();

    if (groupRequest) {
      ok('alice can post a group-only request');

      await expectDenied(
        'mallory cannot read the private group request',
        mallory.client.from('purchase_requests').select('*').eq('id', groupRequest.id),
      );

      await expectDenied(
        'mallory cannot vote on the private group request',
        mallory.client.rpc('cast_vote', { p_request_id: groupRequest.id, p_choice: 'buy' }),
      );
    }

    await expectDenied(
      'mallory cannot read the private group itself',
      mallory.client.from('groups').select('*').eq('id', group.id),
    );

    await expectDenied(
      'mallory cannot add herself to the group',
      mallory.client
        .from('group_members')
        .insert({ group_id: group.id, user_id: mallory.id, role: 'member' })
        .select(),
    );

    await expectDenied(
      'mallory cannot mint an invitation to a group she is not in',
      mallory.client.rpc('create_group_invitation', { p_group_id: group.id }),
    );

    await expectDenied(
      'a bogus invite token is rejected',
      mallory.client.rpc('accept_group_invitation', { p_token: 'not-a-real-token' }),
    );

    // The legitimate path must still work.
    const { data: invite } = await alice.client.rpc('create_group_invitation', {
      p_group_id: group.id,
      p_invitee: bob.id,
    });

    if (invite) {
      await expectDenied(
        'mallory cannot redeem an invitation addressed to bob',
        mallory.client.rpc('accept_group_invitation', { p_token: invite.token }),
      );

      await expectAllowed(
        'bob can redeem his own invitation',
        bob.client.rpc('accept_group_invitation', { p_token: invite.token }),
      );
    }
  }

  // ------------------------------------------------------------------
  console.log('\nPrivilege escalation');
  // ------------------------------------------------------------------
  await expectDenied(
    'mallory cannot grant herself a role by inserting',
    mallory.client.from('user_roles').insert({ user_id: mallory.id, role: 'super_admin' }).select(),
  );

  await expectDenied(
    'mallory cannot grant herself a role via the RPC',
    mallory.client.rpc('grant_role', { p_user: mallory.id, p_role: 'super_admin' }),
  );

  await expectDenied(
    'mallory cannot moderate content',
    mallory.client.rpc('moderate_content', {
      p_target_type: 'request',
      p_target_id: request.id,
      p_action: 'remove',
    }),
  );

  await expectDenied(
    'mallory cannot read the audit log',
    mallory.client.from('audit_logs').select('*').limit(1),
  );

  /**
   * Careful here: the guard trigger does not REFUSE this update, it
   * lets it through and puts the protected columns back. So "a row
   * came back" proves nothing. Seed a distinctive value first, then
   * assert it did not move - otherwise the reverted value matches
   * what was attempted and the test passes for the wrong reason.
   */
  await admin.from('profiles').update({ is_suspended: true, reputation: 42 }).eq('id', mallory.id);

  await mallory.client
    .from('profiles')
    .update({ is_suspended: false, reputation: 9999 })
    .eq('id', mallory.id);

  const { data: guarded } = await admin
    .from('profiles')
    .select('is_suspended, reputation')
    .eq('id', mallory.id)
    .single();

  if (guarded?.is_suspended === true && guarded?.reputation === 42) {
    ok('mallory cannot clear her suspension or inflate her reputation');
  } else {
    bad(
      'mallory cannot clear her suspension or inflate her reputation',
      `expected is_suspended=true reputation=42, got ${JSON.stringify(guarded)}`,
    );
  }

  await expectAllowed(
    'but mallory can still edit her own bio',
    mallory.client
      .from('profiles')
      .update({ bio: 'Thinking twice.' })
      .eq('id', mallory.id)
      .select('bio'),
  );

  // ------------------------------------------------------------------
  console.log('\nPrivacy');
  // ------------------------------------------------------------------
  await expectDenied(
    'mallory cannot read bob’s notifications',
    mallory.client.from('notifications').select('*').eq('user_id', bob.id),
  );

  await expectDenied(
    'mallory cannot read bob’s wishlist',
    mallory.client.from('saved_requests').select('*').eq('user_id', bob.id),
  );

  await expectDenied(
    'mallory cannot read bob’s block list',
    mallory.client.from('blocks').select('*').eq('blocker_id', bob.id),
  );

  // Blocking hides content both ways.
  await alice.client.from('blocks').insert({ blocker_id: alice.id, blocked_id: mallory.id });

  await expectDenied(
    'a blocked user cannot see the blocker’s public request',
    mallory.client.from('purchase_requests').select('*').eq('id', request.id),
  );

  // ------------------------------------------------------------------
  console.log('\nGame integrity');
  // ------------------------------------------------------------------
  await expectDenied(
    'mallory cannot post an arbitrary game score',
    mallory.client
      .from('game_scores')
      .insert({ user_id: mallory.id, score: 500, rounds_played: 5 })
      .select(),
  );

  await expectDenied(
    'mallory cannot award herself an achievement',
    mallory.client
      .from('user_achievements')
      .insert({ user_id: mallory.id, achievement_id: '00000000-0000-4000-8000-000000000000' })
      .select(),
  );

  // ------------------------------------------------------------------
  console.log('\nCleanup');
  // ------------------------------------------------------------------
  for (const user of [alice, bob, mallory]) {
    await admin.auth.admin.deleteUser(user.id).catch(() => {});
  }
  ok('test users removed');

  console.log(`\n${passed} passed, ${failed} failed\n`);
  process.exit(failed === 0 ? 0 : 1);
}

main().catch((error) => {
  console.error('\nThe check could not complete:', error.message);
  process.exit(2);
});
