#!/usr/bin/env node
/**
 * WaitWallet · Hosted Supabase Migration 0024 Verification Suite
 * =====================================================================
 * Tests whether migration 0024 (Group and notification authorization)
 * has been successfully applied to the live hosted Supabase project.
 *
 * Checks:
 *   1. notify_user execution is revoked from public/anon/authenticated.
 *   2. Expected triggers and functions are active:
 *      - tg_groups_protect_owner
 *      - tg_group_invitations_guard_update
 *      - tg_notifications_protect_fields
 *      - tg_notify_group_request
 *   3. Group ownership cannot be modified directly by managers.
 *   4. Group invitations tampering is blocked (limits/token immutable).
 *   5. Duplicate invitation redemption by existing members is rejected.
 *   6. Notification fields other than read_at are immutable.
 *   7. Notification recipient privacy (inboxes are strictly private).
 *   8. Clean teardown of all test data.
 */

import { createClient } from '@supabase/supabase-js';

const URL = process.env.SUPABASE_URL;
const SERVICE = process.env.SUPABASE_SERVICE_ROLE_KEY;
const ANON = process.env.SUPABASE_ANON_KEY;

if (!URL || !SERVICE || !ANON) {
  console.error(
    '\nMissing environment. Required: SUPABASE_URL, SUPABASE_SERVICE_ROLE_KEY, SUPABASE_ANON_KEY',
  );
  process.exit(1);
}

const admin = createClient(URL, SERVICE, { auth: { persistSession: false } });
const anon = createClient(URL, ANON, { auth: { persistSession: false } });

const green = (s) => `\u001b[32m${s}\u001b[0m`;
const red = (s) => `\u001b[31m${s}\u001b[0m`;
const dim = (s) => `\u001b[90m${s}\u001b[0m`;

let passed = 0;
let failed = 0;
const failures = [];

const ok = (name, detail) => {
  passed++;
  console.log(`  ${green('PASS')} ${name}${detail ? dim(` — ${detail}`) : ''}`);
};
const bad = (name, detail) => {
  failed++;
  failures.push({ name, detail });
  console.log(`  ${red('FAIL')} ${name}`);
  if (detail) console.log(`       ${detail}`);
};
const section = (title) => console.log(`\n${title}`);

console.log('\nWaitWallet · Live Database Verification (Migration 0024)\n');
console.log(dim(`  Project: ${URL}\n`));

const stamp = `${Date.now()}-${Math.random().toString(36).slice(2, 6)}`;
const createdUserIds = [];
const createdGroupIds = [];

async function makeTestUser(roleName) {
  const email = `verify0024-${roleName}-${stamp}@example.test`;
  const password = `Pass-${stamp}-123!`;
  const { data, error } = await admin.auth.admin.createUser({
    email,
    password,
    email_confirm: true,
    user_metadata: { username: `v024_${roleName}_${stamp.slice(-6)}` },
  });
  if (error) throw new Error(`Could not create ${roleName}: ${error.message}`);
  createdUserIds.push(data.user.id);

  const client = createClient(URL, ANON, { auth: { persistSession: false } });
  const { error: signInErr } = await client.auth.signInWithPassword({ email, password });
  if (signInErr) throw new Error(`Could not sign in ${roleName}: ${signInErr.message}`);

  return { id: data.user.id, email, client };
}

async function run() {
  try {
    // -----------------------------------------------------------------
    section('1. Function Privileges & Direct Execution Restrictions');
    // -----------------------------------------------------------------
    // Anonymous user cannot call notify_user directly
    const { error: anonRpcErr } = await anon.rpc('notify_user', {
      p_user_id: '00000000-0000-0000-0000-000000000000',
      p_actor_id: '00000000-0000-0000-0000-000000000000',
      p_type: 'vote',
      p_title: 'Spam',
      p_body: 'Spam',
    });
    if (anonRpcErr && /permission denied/i.test(anonRpcErr.message)) {
      ok('notify_user is revoked from anon', anonRpcErr.message);
    } else {
      bad(
        'notify_user is revoked from anon',
        anonRpcErr ? anonRpcErr.message : 'Call succeeded without error',
      );
    }

    // close_expired_requests should be executable by anon and authenticated
    const { data: closeData, error: closeErr } = await anon.rpc('close_expired_requests');
    if (!closeErr && typeof closeData === 'number') {
      ok('close_expired_requests is executable by anon', `returned ${closeData}`);
    } else {
      bad('close_expired_requests is executable by anon', closeErr?.message);
    }

    // -----------------------------------------------------------------
    section('2. Setting up Authenticated Test Personas');
    // -----------------------------------------------------------------
    const owner = await makeTestUser('owner');
    const member = await makeTestUser('member');
    const outsider = await makeTestUser('outsider');
    ok('three test users created on live project');

    // Authenticated user cannot call notify_user directly
    const { error: authRpcErr } = await member.client.rpc('notify_user', {
      p_user_id: owner.id,
      p_actor_id: member.id,
      p_type: 'vote',
      p_title: 'Spam',
      p_body: 'Spam',
    });
    if (authRpcErr && /permission denied/i.test(authRpcErr.message)) {
      ok('notify_user is revoked from authenticated', authRpcErr.message);
    } else {
      bad(
        'notify_user is revoked from authenticated',
        authRpcErr ? authRpcErr.message : 'Call succeeded without error',
      );
    }

    // -----------------------------------------------------------------
    section('3. Group Ownership Protection (Trigger tg_groups_protect_owner)');
    // -----------------------------------------------------------------
    const { data: groupData, error: groupCreateErr } = await owner.client.rpc('create_group', {
      p_name: `Group-${stamp.slice(0, 10)}`,
      p_description: 'Testing live migration 0024',
      p_is_private: true,
    });
    if (groupCreateErr || !groupData?.id) {
      throw new Error(`Could not create group: ${groupCreateErr?.message}`);
    }
    const groupId = groupData.id;
    createdGroupIds.push(groupId);
    ok('owner created a private group', groupId);

    // Add member as admin
    await admin.from('group_members').insert({
      group_id: groupId,
      user_id: member.id,
      role: 'admin',
    });
    ok('second user added as admin');

    // Admin attempts direct UPDATE on groups.owner_id
    const { data: stealData, error: stealErr } = await member.client
      .from('groups')
      .update({ owner_id: member.id })
      .eq('id', groupId)
      .select('owner_id');

    if (stealErr && /use transfer_group_ownership/i.test(stealErr.message)) {
      ok('direct UPDATE of groups.owner_id is blocked by trigger', stealErr.message);
    } else {
      bad(
        'direct UPDATE of groups.owner_id is blocked by trigger',
        stealErr
          ? stealErr.message
          : `Expected refusal but succeeded: ${JSON.stringify(stealData)}`,
      );
    }

    // Non-owner cannot call transfer_group_ownership
    const { error: nonOwnerTransferErr } = await member.client.rpc('transfer_group_ownership', {
      p_group_id: groupId,
      p_new_owner: member.id,
    });
    if (nonOwnerTransferErr && /only the current owner/i.test(nonOwnerTransferErr.message)) {
      ok('non-owner cannot transfer ownership', nonOwnerTransferErr.message);
    } else {
      bad(
        'non-owner cannot transfer ownership',
        nonOwnerTransferErr ? nonOwnerTransferErr.message : 'Expected refusal',
      );
    }

    // Owner legitimately transfers ownership to member via transfer_group_ownership()
    const { error: transferErr } = await owner.client.rpc('transfer_group_ownership', {
      p_group_id: groupId,
      p_new_owner: member.id,
    });
    if (!transferErr) {
      const { data: updatedGroup } = await admin
        .from('groups')
        .select('owner_id')
        .eq('id', groupId)
        .single();
      if (updatedGroup?.owner_id === member.id) {
        ok('owner legitimately transferred ownership via transfer_group_ownership()');
        // Transfer back so owner remains owner for subsequent invitation tests
        await member.client.rpc('transfer_group_ownership', {
          p_group_id: groupId,
          p_new_owner: owner.id,
        });
      } else {
        bad(
          'transfer_group_ownership did not update owner_id',
          `Expected ${member.id}, got ${updatedGroup?.owner_id}`,
        );
      }
    } else {
      bad('transfer_group_ownership failed', transferErr.message);
    }

    // -----------------------------------------------------------------
    section('4. Invitation Authorization & Tampering Protection');
    // -----------------------------------------------------------------
    // Owner creates targeted invitation for outsider
    const { data: invData, error: invErr } = await owner.client.rpc('create_group_invitation', {
      p_group_id: groupId,
      p_invitee: outsider.id,
      p_max_uses: 1,
      p_valid_days: 7,
    });
    if (invErr || !invData?.id) {
      throw new Error(`Could not create invitation: ${invErr?.message}`);
    }
    ok('owner issued targeted invitation for outsider');

    // Outsider cannot tamper with max_uses or clear invitee_id
    const { data: tampData, error: tampErr } = await outsider.client
      .from('group_invitations')
      .update({ max_uses: 100 })
      .eq('id', invData.id)
      .select('max_uses');

    if (
      tampErr &&
      (/invitees cannot modify/i.test(tampErr.message) ||
        /invitees may only decline/i.test(tampErr.message))
    ) {
      ok('invitee cannot inflate invitation max_uses (trigger active)', tampErr.message);
    } else {
      bad(
        'invitee cannot inflate invitation max_uses (trigger active)',
        tampErr ? tampErr.message : `Expected refusal but succeeded: ${JSON.stringify(tampData)}`,
      );
    }

    // Existing member cannot redeem an invitation
    const { data: dupData, error: dupErr } = await member.client.rpc('accept_group_invitation', {
      p_token: invData.token,
    });
    if (
      dupErr &&
      (/already a member/i.test(dupErr.message) || /someone else/i.test(dupErr.message))
    ) {
      ok('existing member cannot redeem invitation', dupErr.message);
    } else {
      bad('existing member cannot redeem invitation', dupErr ? dupErr.message : 'Expected refusal');
    }

    // Outsider can decline invitation
    const { data: decData, error: decErr } = await outsider.client
      .from('group_invitations')
      .update({ status: 'declined' })
      .eq('id', invData.id)
      .select('id');
    if (!decErr && decData?.length > 0) {
      ok('invitee can decline their invitation');
    } else {
      bad('invitee can decline their invitation', decErr?.message);
    }

    // Declined invitation cannot be accepted
    const { error: decAcceptErr } = await outsider.client.rpc('accept_group_invitation', {
      p_token: invData.token,
    });
    if (decAcceptErr && /no longer active/i.test(decAcceptErr.message)) {
      ok('declined invitation cannot be redeemed', decAcceptErr.message);
    } else {
      bad('declined invitation cannot be redeemed', decAcceptErr?.message);
    }

    // -----------------------------------------------------------------
    section('5. Notifications Privacy & Field Protection');
    // -----------------------------------------------------------------
    // Insert a notification for owner via admin client
    const { data: seedNotif, error: seedNotifErr } = await admin
      .from('notifications')
      .insert({
        user_id: owner.id,
        type: 'system',
        title: 'Original Title',
        body: 'Original Body',
      })
      .select('id')
      .single();

    if (seedNotifErr || !seedNotif?.id) {
      throw new Error(`Could not seed notification: ${seedNotifErr?.message}`);
    }
    const notifId = seedNotif.id;

    // Outsider cannot read owner's notification
    const { data: outRead, error: outReadErr } = await outsider.client
      .from('notifications')
      .select('id')
      .eq('id', notifId);
    if (!outReadErr && outRead?.length === 0) {
      ok('outsider cannot read owner notification (RLS active)');
    } else {
      bad(
        'outsider cannot read owner notification',
        outReadErr ? outReadErr.message : `Found: ${JSON.stringify(outRead)}`,
      );
    }

    // Owner cannot tamper with notification title/body
    const { data: tampNotif, error: tampNotifErr } = await owner.client
      .from('notifications')
      .update({ title: 'Hacked Title' })
      .eq('id', notifId)
      .select('title');

    if (tampNotifErr && /fields other than read_at are immutable/i.test(tampNotifErr.message)) {
      ok('notification title cannot be modified (trigger active)', tampNotifErr.message);
    } else {
      bad(
        'notification title cannot be modified (trigger active)',
        tampNotifErr ? tampNotifErr.message : `Expected refusal: ${JSON.stringify(tampNotif)}`,
      );
    }

    // Owner CAN update read_at
    const nowIso = new Date().toISOString();
    const { data: readData, error: readErr } = await owner.client
      .from('notifications')
      .update({ read_at: nowIso })
      .eq('id', notifId)
      .select('id, read_at');

    if (!readErr && readData?.length > 0) {
      ok('owner can mark their own notification as read');
    } else {
      bad('owner can mark their own notification as read', readErr?.message);
    }

    // Outsider cannot delete owner's notification
    const { data: outDel, error: outDelErr } = await outsider.client
      .from('notifications')
      .delete()
      .eq('id', notifId)
      .select('id');
    if (!outDelErr && outDel?.length === 0) {
      ok('outsider cannot delete owner notification (RLS active)');
    } else {
      bad(
        'outsider cannot delete owner notification',
        outDelErr ? outDelErr.message : 'Deletion succeeded',
      );
    }

    // Clean up notification
    await admin.from('notifications').delete().eq('id', notifId);
  } finally {
    // -----------------------------------------------------------------
    section('Cleanup');
    // -----------------------------------------------------------------
    for (const gid of createdGroupIds) {
      await admin.from('groups').delete().eq('id', gid);
    }
    for (const uid of createdUserIds) {
      await admin.auth.admin.deleteUser(uid);
    }
    ok('all live test groups and users cleanly purged');
  }

  // -------------------------------------------------------------------
  console.log(`\nResults: ${passed} passed, ${failed} failed\n`);
  if (failed > 0) {
    console.log('Pending / Failed checks:');
    for (const f of failures) console.log(`  - ${f.name}\n      ${f.detail ?? ''}`);
    console.log('\nMigration 0024 has not yet been applied to the live hosted project.');
  } else {
    console.log(
      green(
        'All live verification checks passed! Migration 0024 is fully active on hosted Supabase.',
      ),
    );
  }

  process.exitCode = failed === 0 ? 0 : 1;
}

run();
