#!/usr/bin/env node
/**
 * WaitWallet · private groups and notification authorization
 * =====================================================================
 *   npm run test:groups
 *
 * Two questions, asked as seven users against the real migrations on an
 * in-process Postgres:
 *
 *   1. Can somebody outside a private group reach anything inside it?
 *      The group row, its members, its requests, the conversation on
 *      those requests, its invitations.
 *
 *   2. Can a notification reach somebody who should not get it?
 *      Across a block, against a stated preference, about content they
 *      cannot see, or in somebody else's inbox.
 *
 * The second question is the one that is easy to get wrong, because a
 * notification is a *copy* of content. A policy can protect the
 * request and still let its title through in a notification body.
 */

import { readFile, readdir } from 'node:fs/promises';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

import { PGlite } from '@electric-sql/pglite';
import { citext } from '@electric-sql/pglite/contrib/citext';
import { pg_trgm } from '@electric-sql/pglite/contrib/pg_trgm';
import { pgcrypto } from '@electric-sql/pglite/contrib/pgcrypto';

const here = dirname(fileURLToPath(import.meta.url));
const migrationsDir = join(here, '..', 'migrations');
const seedFile = join(here, '..', 'seed.sql');
const shimFile = join(here, 'supabase-shim.sql');

let passed = 0;
let failed = 0;
const failures = [];

const green = (s) => `\u001b[32m${s}\u001b[0m`;
const red = (s) => `\u001b[31m${s}\u001b[0m`;
const dim = (s) => `\u001b[90m${s}\u001b[0m`;

const ok = (name, detail) => {
  passed += 1;
  console.log(`  ${green('PASS')} ${name}${detail ? dim(` — ${detail}`) : ''}`);
};
const bad = (name, detail) => {
  failed += 1;
  failures.push({ name, detail });
  console.log(`  ${red('FAIL')} ${name}`);
  if (detail) console.log(`       ${detail}`);
};
const section = (title) => console.log(`\n${title}`);

const db = await new PGlite({ extensions: { citext, pg_trgm, pgcrypto } });

async function asUser(id) {
  await db.exec('reset role;');
  await db.query('select set_config($1, $2, false)', ['request.jwt.claim.sub', id]);
  await db.exec('set role authenticated;');
}
async function asAdmin() {
  await db.exec('reset role;');
  await db.query('select set_config($1, $2, false)', ['request.jwt.claim.sub', '']);
}

async function expectDenied(name, sql, params = []) {
  try {
    const result = await db.query(sql, params);
    if (!result.rows || result.rows.length === 0) return ok(name, 'no rows');
    bad(
      name,
      `Expected refusal, but it SUCCEEDED: ${JSON.stringify(result.rows[0]).slice(0, 150)}`,
    );
  } catch (error) {
    ok(name, String(error.message).split('\n')[0].slice(0, 80));
  }
}

async function expectAllowed(name, sql, params = []) {
  try {
    const result = await db.query(sql, params);
    if (result.rows && result.rows.length === 0 && /returning/i.test(sql)) {
      return bad(name, 'Expected success but RLS filtered the row out (0 rows).');
    }
    ok(name);
    return result;
  } catch (error) {
    bad(name, String(error.message).split('\n')[0]);
    return null;
  }
}

async function expectEquals(name, sql, expected, params = []) {
  try {
    const result = await db.query(sql, params);
    const actual = JSON.stringify(result.rows[0] ?? null);
    if (actual === JSON.stringify(expected)) return ok(name, actual);
    bad(name, `Expected ${JSON.stringify(expected)}, got ${actual}`);
  } catch (error) {
    bad(name, String(error.message).split('\n')[0]);
  }
}

/** Count rows in someone's inbox, read as superuser. */
async function inbox(userId, type = null) {
  await asAdmin();
  const { rows } = await db.query(
    `select count(*)::int as n from public.notifications
      where user_id = $1 and ($2::public.notification_type is null or type = $2)`,
    [userId, type],
  );
  return rows[0].n;
}

// ---------------------------------------------------------------------
// Build
// ---------------------------------------------------------------------
console.log('\nWaitWallet · private groups and notification authorization\n');
section('Schema');

await db.exec(await readFile(shimFile, 'utf8'));
const migrations = (await readdir(migrationsDir)).filter((f) => f.endsWith('.sql')).sort();
for (const file of migrations) {
  try {
    await db.exec(await readFile(join(migrationsDir, file), 'utf8'));
  } catch (error) {
    bad(`migration ${file}`, error.message);
    process.exit(1);
  }
}
await db.exec(await readFile(seedFile, 'utf8'));
await db.exec(`
  grant usage on schema public to anon, authenticated;
  grant select on all tables in schema public to anon, authenticated;
  grant insert, update, delete on all tables in schema public to authenticated;
  grant execute on all functions in schema public to anon, authenticated;
  revoke all on function public.notify_user(uuid, uuid, public.notification_type, text, text, jsonb, uuid, uuid, uuid) from public, anon, authenticated;
`);
ok(`schema built — ${migrations.length} migrations`);

const users = {};
for (const name of ['owner', 'admin', 'member', 'quiet', 'blocker', 'outsider', 'invitee']) {
  await asAdmin();
  const { rows } = await db.query(`insert into auth.users (email) values ($1) returning id`, [
    `${name}@groups.local`,
  ]);
  users[name] = rows[0].id;
  await db.query(`update public.profiles set username = $2 where id = $1`, [rows[0].id, name]);
}
ok(`seven users — ${Object.keys(users).join(', ')}`);

const categoryId = (
  await (async () => {
    await asAdmin();
    return db.query(`select id from public.categories limit 1`);
  })()
).rows[0].id;

// =====================================================================
section('Creating a private group & Ownership protection');
// =====================================================================
await asUser(users.owner);
const groupResult = await expectAllowed(
  'a user can create a private group',
  `select id from public.create_group('Flat 3 purchases', 'What we buy together', true)`,
);
const groupId = groupResult.rows[0].id;

await expectEquals(
  'the creator is its owner',
  `select role::text from public.group_members where group_id = $1 and user_id = $2`,
  { role: 'owner' },
  [groupId, users.owner],
);

// Put admin, member, quiet and blocker in the group.
await asAdmin();
for (const name of ['admin', 'member', 'quiet', 'blocker']) {
  await db.query(`insert into public.group_members (group_id, user_id, role) values ($1, $2, $3)`, [
    groupId,
    users[name],
    name === 'admin' ? 'admin' : 'member',
  ]);
}
ok('four more members added');

// A group manager (admin) CANNOT steal group ownership by updating groups directly.
await asUser(users.admin);
await expectDenied(
  'an admin cannot hijack group ownership via UPDATE on groups',
  `update public.groups set owner_id = $1 where id = $2 returning owner_id`,
  [users.admin, groupId],
);

// =====================================================================
section('Non-members cannot reach private group content');
// =====================================================================
await asAdmin();
const { rows: reqRows } = await db.query(
  `insert into public.purchase_requests
     (author_id, title, price, currency, reason, category_id, urgency,
      visibility, group_id, closes_at)
   values ($1, 'Shared coffee machine', 450, 'GBP', 'Ours is broken.', $2, 'medium',
           'group', $3, timezone('utc', now()) + interval '2 days')
   returning id`,
  [users.owner, categoryId, groupId],
);
const groupRequest = reqRows[0].id;

const { rows: comRows } = await db.query(
  `insert into public.comments (request_id, author_id, body)
   values ($1, $2, 'The refurbished one is half the price.') returning id`,
  [groupRequest, users.member],
);
const groupComment = comRows[0].id;

await asUser(users.outsider);

await expectEquals(
  'an outsider cannot see the group itself',
  `select count(*)::int as n from public.groups where id = $1`,
  { n: 0 },
  [groupId],
);

await expectEquals(
  'nor who is in it',
  `select count(*)::int as n from public.group_members where group_id = $1`,
  { n: 0 },
  [groupId],
);

await expectEquals(
  'nor the request posted to it',
  `select count(*)::int as n from public.purchase_requests where id = $1`,
  { n: 0 },
  [groupRequest],
);

await expectEquals(
  'nor the conversation on that request',
  `select count(*)::int as n from public.comments where request_id = $1`,
  { n: 0 },
  [groupRequest],
);

await expectEquals(
  'nor its invitations',
  `select count(*)::int as n from public.group_invitations where group_id = $1`,
  { n: 0 },
  [groupId],
);

await expectDenied(
  'an outsider cannot comment on it',
  `insert into public.comments (request_id, author_id, body)
   values ($1, $2, 'Let me in') returning id`,
  [groupRequest, users.outsider],
);

await expectDenied(
  'an outsider cannot post a request into the group',
  `insert into public.purchase_requests
     (author_id, title, price, currency, reason, category_id, urgency,
      visibility, group_id, closes_at)
   values ($1, 'Gatecrash', 10, 'GBP', 'Because.', $2, 'low', 'group', $3,
           timezone('utc', now()) + interval '1 day')
   returning id`,
  [users.outsider, categoryId, groupId],
);

await expectDenied(
  'an outsider cannot add themselves as a member',
  `insert into public.group_members (group_id, user_id, role)
   values ($1, $2, 'member') returning user_id`,
  [groupId, users.outsider],
);

// And a member can do what the outsider could not.
await asUser(users.member);
await expectEquals(
  'a member sees the group',
  `select count(*)::int as n from public.groups where id = $1`,
  { n: 1 },
  [groupId],
);
await expectEquals(
  'a member sees the request and the conversation',
  `select
     (select count(*)::int from public.purchase_requests where id = $1) as requests,
     (select count(*)::int from public.comments where request_id = $1) as comments`,
  { requests: 1, comments: 1 },
  [groupRequest],
);

// =====================================================================
section('Leaving ends access immediately');
// =====================================================================
await asAdmin();
await db.query(`delete from public.group_members where group_id = $1 and user_id = $2`, [
  groupId,
  users.quiet,
]);

await asUser(users.quiet);
await expectEquals(
  'a removed member can no longer see the group request',
  `select count(*)::int as n from public.purchase_requests where id = $1`,
  { n: 0 },
  [groupRequest],
);

await expectEquals(
  'nor the comments on it',
  `select count(*)::int as n from public.comments where id = $1`,
  { n: 0 },
  [groupComment],
);

// Put them back for the notification tests.
await asAdmin();
await db.query(
  `insert into public.group_members (group_id, user_id, role) values ($1, $2, 'member')`,
  [groupId, users.quiet],
);

// =====================================================================
section('Roles');
// =====================================================================
await asUser(users.member);
await expectDenied(
  'a plain member cannot change anyone’s role',
  `update public.group_members set role = 'admin'
    where group_id = $1 and user_id = $2 returning role`,
  [groupId, users.member],
);

await expectEquals(
  'and the role really did not move',
  `select role::text from public.group_members where group_id = $1 and user_id = $2`,
  { role: 'member' },
  [groupId, users.member],
);

await expectDenied(
  'a plain member cannot remove another member',
  `delete from public.group_members where group_id = $1 and user_id = $2 returning user_id`,
  [groupId, users.blocker],
);

await expectDenied(
  'a plain member cannot invite when the group does not allow it',
  `select id from public.create_group_invitation($1, null, 1, 7)`,
  [groupId],
);

await asUser(users.admin);
await expectAllowed(
  'an admin can promote someone',
  `update public.group_members set role = 'admin'
    where group_id = $1 and user_id = $2 returning role`,
  [groupId, users.member],
);

await asAdmin();
await db.query(
  `update public.group_members set role = 'member' where group_id = $1 and user_id = $2`,
  [groupId, users.member],
);

await asUser(users.admin);
await expectDenied(
  'not even an admin can remove the owner',
  `delete from public.group_members where group_id = $1 and user_id = $2 returning user_id`,
  [groupId, users.owner],
);

await asUser(users.owner);
await expectDenied(
  'and the owner cannot leave their own group',
  `delete from public.group_members where group_id = $1 and user_id = $2 returning user_id`,
  [groupId, users.owner],
);

await asUser(users.outsider);
await expectDenied(
  'an outsider cannot delete the group',
  `delete from public.groups where id = $1 returning id`,
  [groupId],
);

// =====================================================================
section('Invitations');
// =====================================================================
await asUser(users.owner);
const inviteResult = await expectAllowed(
  'the owner can issue a targeted invitation',
  `select id, token from public.create_group_invitation($1, $2, 1, 7)`,
  [groupId, users.invitee],
);
const inviteId = inviteResult.rows[0].id;
const inviteToken = inviteResult.rows[0].token;

await asUser(users.outsider);
await expectEquals(
  'a stranger cannot read the invitation, so cannot steal the token',
  `select count(*)::int as n from public.group_invitations where token = $1`,
  { n: 0 },
  [inviteToken],
);

await expectDenied(
  'and cannot redeem an invitation addressed to someone else',
  `select id from public.accept_group_invitation($1)`,
  [inviteToken],
);

// Invitee cannot tamper with invitation limits or clear invitee_id.
await asUser(users.invitee);
await expectDenied(
  'an invitee cannot inflate invitation max_uses',
  `update public.group_invitations set max_uses = 100 where id = $1 returning max_uses`,
  [inviteId],
);
await expectDenied(
  'an invitee cannot change the invitation token',
  `update public.group_invitations set token = 'hacked-token' where id = $1 returning token`,
  [inviteId],
);
await expectDenied(
  'an invitee cannot clear invitee_id to make it an open link',
  `update public.group_invitations set invitee_id = null where id = $1 returning id`,
  [inviteId],
);

await asUser(users.invitee);
await expectAllowed(
  'its addressee can redeem it',
  `select id from public.accept_group_invitation($1)`,
  [inviteToken],
);

await expectDenied(
  'a used-up invitation cannot be redeemed again',
  `select id from public.accept_group_invitation($1)`,
  [inviteToken],
);

// Existing member cannot redeem an invitation.
await asUser(users.owner);
const { rows: reuseRows } = await db.query(
  `select token from public.create_group_invitation($1, null, 5, 7)`,
  [groupId],
);
await asUser(users.member);
await expectDenied(
  'an existing member cannot redeem an invitation to join again',
  `select id from public.accept_group_invitation($1)`,
  [reuseRows[0].token],
);

// Expiry.
await asUser(users.owner);
const { rows: expRows } = await db.query(
  `select id, token from public.create_group_invitation($1, null, 5, 7)`,
  [groupId],
);
await asAdmin();
await db.query(
  `update public.group_invitations set expires_at = timezone('utc', now()) - interval '1 hour'
    where id = $1`,
  [expRows[0].id],
);
await asUser(users.outsider);
await expectDenied(
  'an expired invitation is refused',
  `select id from public.accept_group_invitation($1)`,
  [expRows[0].token],
);

// Revocation.
await asUser(users.owner);
const { rows: revRows } = await db.query(
  `select id, token from public.create_group_invitation($1, null, 5, 7)`,
  [groupId],
);
await db.query(`update public.group_invitations set status = 'revoked' where id = $1`, [
  revRows[0].id,
]);
await asUser(users.outsider);
await expectDenied(
  'a revoked invitation is refused',
  `select id from public.accept_group_invitation($1)`,
  [revRows[0].token],
);

// Decline invitation.
await asUser(users.owner);
const { rows: decRows } = await db.query(
  `select id, token from public.create_group_invitation($1, $2, 1, 7)`,
  [groupId, users.outsider],
);
await asUser(users.outsider);
await expectAllowed(
  'an invitee can decline their invitation',
  `update public.group_invitations set status = 'declined' where id = $1 returning id`,
  [decRows[0].id],
);
await expectDenied(
  'a declined invitation cannot be redeemed',
  `select id from public.accept_group_invitation($1)`,
  [decRows[0].token],
);

// Blocking and invitations.
await asUser(users.outsider);
await db.query(`insert into public.blocks (blocker_id, blocked_id) values ($1, $2)`, [
  users.outsider,
  users.owner,
]);
const notifsBefore = await inbox(users.outsider, 'group_invite');
await asUser(users.owner);
await expectDenied(
  'an invitation cannot be sent to someone who has blocked you',
  `select id from public.create_group_invitation($1, $2, 1, 7)`,
  [groupId, users.outsider],
);

const notifsAfter = await inbox(users.outsider, 'group_invite');
if (notifsAfter === notifsBefore) {
  ok('and no notification was left behind for them');
} else {
  bad(
    'notification was left behind for blocked outsider',
    `found ${notifsAfter - notifsBefore} new rows`,
  );
}

// Admin cannot invite someone who blocked the group owner.
await asUser(users.admin);
await expectDenied(
  'an admin cannot invite someone who blocked the group owner',
  `select id from public.create_group_invitation($1, $2, 1, 7)`,
  [groupId, users.outsider],
);

// Blocked user cannot redeem an open link to a group owned by someone they blocked.
await asUser(users.admin);
const { rows: openRows } = await db.query(
  `select token from public.create_group_invitation($1, null, 5, 7)`,
  [groupId],
);
await asUser(users.outsider);
await expectDenied(
  'someone who blocked the group owner cannot redeem an open invitation',
  `select id from public.accept_group_invitation($1)`,
  [openRows[0].token],
);

// =====================================================================
section('Ownership transfer');
// =====================================================================
await asUser(users.member);
await expectDenied(
  'a plain member cannot transfer group ownership',
  `select public.transfer_group_ownership($1, $2)`,
  [groupId, users.member],
);

await asUser(users.owner);
await expectAllowed(
  'the owner can transfer group ownership to an existing member',
  `select public.transfer_group_ownership($1, $2)`,
  [groupId, users.admin],
);

await expectEquals(
  'the new owner is recorded on the group',
  `select owner_id from public.groups where id = $1`,
  { owner_id: users.admin },
  [groupId],
);

await asUser(users.admin);
await expectEquals(
  'the new owner received a notification of ownership',
  `select count(*)::int as n from public.notifications where user_id = $1 and title = 'Group ownership transferred'`,
  { n: 1 },
  [users.admin],
);

// Hand ownership back to owner for subsequent tests.
await asUser(users.admin);
await expectAllowed(
  'the admin hands ownership back to the original owner',
  `select public.transfer_group_ownership($1, $2)`,
  [groupId, users.owner],
);

// =====================================================================
section('Notification recipients & authorization');
// =====================================================================
await asAdmin();
await db.query(`delete from public.notifications`);

// Direct RPC call to notify_user must be refused.
await asUser(users.member);
await expectDenied(
  'an authenticated user cannot invoke notify_user directly via RPC',
  `select public.notify_user($1, $2, 'vote'::public.notification_type, 'Forged', 'Spam')`,
  [users.owner, users.member],
);

// A public request to vote and comment on.
await asAdmin();
const { rows: pubRows } = await db.query(
  `insert into public.purchase_requests
     (author_id, title, price, currency, reason, category_id, urgency, visibility, closes_at)
   values ($1, 'Running shoes', 120, 'GBP', 'Mine are worn out.', $2, 'medium', 'public',
           timezone('utc', now()) + interval '2 days')
   returning id`,
  [users.owner, categoryId],
);
const publicRequest = pubRows[0].id;

await asUser(users.member);
await db.query(`select * from public.cast_vote($1, 'buy')`, [publicRequest]);

// The recipient sees it in their own inbox.
await asUser(users.owner);
await expectEquals(
  'a vote notifies the author',
  `select count(*)::int as n from public.notifications
    where user_id = $1 and type = 'vote'`,
  { n: 1 },
  [users.owner],
);

// But the voter cannot read the author's inbox.
await asUser(users.member);
await expectEquals(
  'the voter cannot read the author’s vote notification (inbox privacy)',
  `select count(*)::int as n from public.notifications where user_id = $1`,
  { n: 0 },
  [users.owner],
);

// Self-action.
await asUser(users.owner);
await db.query(
  `insert into public.comments (request_id, author_id, body) values ($1, $2, 'Thinking about it')`,
  [publicRequest, users.owner],
);
await expectEquals(
  'commenting on your own request does not notify you',
  `select count(*)::int as n from public.notifications
    where user_id = $1 and type = 'comment'`,
  { n: 0 },
  [users.owner],
);

// Replies.
await asUser(users.member);
const { rows: topRows } = await db.query(
  `insert into public.comments (request_id, author_id, body)
   values ($1, $2, 'What is your budget?') returning id`,
  [publicRequest, users.member],
);
await asUser(users.admin);
await db.query(
  `insert into public.comments (request_id, author_id, parent_id, body)
   values ($1, $2, $3, 'Probably about eighty.')`,
  [publicRequest, users.admin, topRows[0].id],
);

// The comment author sees the reply notification.
await asUser(users.member);
await expectEquals(
  'a reply notifies the comment author',
  `select count(*)::int as n from public.notifications
    where user_id = $1 and type = 'reply'`,
  { n: 1 },
  [users.member],
);

// The replier cannot read the comment author's inbox.
await asUser(users.admin);
await expectEquals(
  'the replier cannot read the comment author’s reply notification',
  `select count(*)::int as n from public.notifications where user_id = $1`,
  { n: 0 },
  [users.member],
);

// Blocking.
await asAdmin();
await db.query(`delete from public.notifications`);
await asUser(users.owner);
await db.query(`insert into public.blocks (blocker_id, blocked_id) values ($1, $2)`, [
  users.owner,
  users.blocker,
]);

await asUser(users.blocker);
await expectDenied(
  'a blocked user cannot even vote on the request',
  `select * from public.cast_vote($1, 'wait')`,
  [publicRequest],
);

await asUser(users.owner);
await expectEquals(
  'so no notification reached the person who blocked them',
  `select count(*)::int as n from public.notifications where user_id = $1`,
  { n: 0 },
  [users.owner],
);

// Preferences.
await asAdmin();
await db.query(`delete from public.notifications`);
await db.query(
  `insert into public.notification_preferences (user_id, on_vote)
   values ($1, false)
   on conflict (user_id) do update set on_vote = false`,
  [users.owner],
);

await asUser(users.admin);
await db.query(`select * from public.cast_vote($1, 'buy')`, [publicRequest]);

await asUser(users.owner);
await expectEquals(
  'a vote notification is withheld when the recipient turned it off',
  `select count(*)::int as n from public.notifications
    where user_id = $1 and type = 'vote'`,
  { n: 0 },
  [users.owner],
);

// =====================================================================
section('Group activity notifications');
// =====================================================================
await asAdmin();
await db.query(`delete from public.notifications`);

// quiet has turned group activity off.
await db.query(
  `insert into public.notification_preferences (user_id, on_group_update)
   values ($1, false)
   on conflict (user_id) do update set on_group_update = false`,
  [users.quiet],
);

await asUser(users.owner);
await expectAllowed(
  'the owner posts something to the group',
  `insert into public.purchase_requests
     (author_id, title, price, currency, reason, category_id, urgency,
      visibility, group_id, closes_at)
   values ($1, 'New kettle', 40, 'GBP', 'The old one leaks.', $2, 'low', 'group', $3,
           timezone('utc', now()) + interval '2 days')
   returning id`,
  [users.owner, categoryId, groupId],
);

// Active members read their notification in their own inboxes.
await asUser(users.member);
await expectEquals(
  'member is told there is something to vote on',
  `select count(*)::int as n from public.notifications
    where type = 'group_update' and user_id = $1`,
  { n: 1 },
  [users.member],
);

await asUser(users.admin);
await expectEquals(
  'admin is told there is something to vote on',
  `select count(*)::int as n from public.notifications
    where type = 'group_update' and user_id = $1`,
  { n: 1 },
  [users.admin],
);

await asUser(users.owner);
await expectEquals(
  'the author is not told about their own post',
  `select count(*)::int as n from public.notifications
    where type = 'group_update' and user_id = $1`,
  { n: 0 },
  [users.owner],
);

await asUser(users.quiet);
await expectEquals(
  'a member who turned group activity off is not told',
  `select count(*)::int as n from public.notifications
    where type = 'group_update' and user_id = $1`,
  { n: 0 },
  [users.quiet],
);

await asUser(users.blocker);
await expectEquals(
  'a member who blocked the author is not told',
  `select count(*)::int as n from public.notifications
    where type = 'group_update' and user_id = $1`,
  { n: 0 },
  [users.blocker],
);

await asUser(users.outsider);
await expectEquals(
  'and no notification about a private group reached a non-member',
  `select count(*)::int as n from public.notifications where user_id = $1`,
  { n: 0 },
  [users.outsider],
);

// =====================================================================
section('Inboxes are private & Notification field protection');
// =====================================================================
await asUser(users.member);
await expectEquals(
  'you can read your own notifications',
  `select count(*)::int as n from public.notifications where user_id = $1`,
  { n: 1 },
  [users.member],
);

await expectEquals(
  'but not somebody else’s',
  `select count(*)::int as n from public.notifications where user_id = $1`,
  { n: 0 },
  [users.admin],
);

await expectDenied(
  'and you cannot put one in their inbox',
  `insert into public.notifications (user_id, type, title, body)
   values ($1, 'system', 'Click here', 'Totally legitimate') returning id`,
  [users.admin],
);

await expectDenied(
  'nor in your own, to forge a badge',
  `insert into public.notifications (user_id, type, title, body)
   values ($1, 'system', 'Hello', 'Me again') returning id`,
  [users.member],
);

// Notification field tampering protection.
await asUser(users.member);
await expectDenied(
  'a user cannot modify the title of their notification',
  `update public.notifications set title = 'Hacked title' where user_id = $1 returning title`,
  [users.member],
);
await expectDenied(
  'a user cannot modify the body of their notification',
  `update public.notifications set body = 'Hacked body' where user_id = $1 returning body`,
  [users.member],
);

// =====================================================================
section('Read and unread');
// =====================================================================
await asUser(users.member);
await expectEquals(
  'a new notification starts unread',
  `select count(*)::int as n from public.notifications
    where user_id = $1 and read_at is null`,
  { n: 1 },
  [users.member],
);

await expectAllowed(
  'you can mark your own as read',
  `update public.notifications set read_at = timezone('utc', now())
    where user_id = $1 and read_at is null returning id`,
  [users.member],
);

await expectEquals(
  'the unread count drops',
  `select count(*)::int as n from public.notifications
    where user_id = $1 and read_at is null`,
  { n: 0 },
  [users.member],
);

await expectDenied(
  'you cannot mark somebody else’s as read',
  `update public.notifications set read_at = timezone('utc', now())
    where user_id = $1 returning id`,
  [users.admin],
);

await expectAllowed(
  'you can delete your own',
  `delete from public.notifications where user_id = $1 returning id`,
  [users.member],
);

await expectDenied(
  'but not somebody else’s',
  `delete from public.notifications where user_id = $1 returning id`,
  [users.admin],
);

// ---------------------------------------------------------------------
console.log(`\n${passed} passed, ${failed} failed\n`);
if (failed > 0) {
  console.log('Failures:');
  for (const f of failures) console.log(`  - ${f.name}\n      ${f.detail ?? ''}`);
  console.log('');
}
await db.close();
process.exitCode = failed === 0 ? 0 : 1;
