#!/usr/bin/env node
/**
 * WaitWallet · Row Level Security verification (no Docker required)
 * =====================================================================
 * Runs the REAL, UNMODIFIED migrations against an in-process Postgres
 * (PGlite — Postgres 18 compiled to WebAssembly) and then attacks the
 * resulting database as three different users.
 *
 *   node supabase/tests/rls-local.mjs
 *
 * Why this exists alongside rls-check.mjs:
 *
 *   rls-local.mjs  (this file)  real Postgres, no Supabase. Tests the
 *                               POLICIES, constraints, triggers and
 *                               functions. Runs anywhere Node runs, so
 *                               it is the one that belongs in CI.
 *
 *   rls-check.mjs               real Supabase, real GoTrue, real JWTs.
 *                               Tests the whole stack including auth.
 *                               Needs a live project.
 *
 * Honest limitations of this harness:
 *   - PGlite is a single session. "Different users" are emulated by
 *     switching `set role` and the JWT subject GUC, which is exactly
 *     what PostgREST does per request — but it is one connection, so
 *     genuinely concurrent behaviour is not exercised.
 *   - The `auth` and `storage` schemas are shims (supabase-shim.sql),
 *     not Supabase's own. Auth token handling is therefore out of scope
 *     here; that is what rls-check.mjs covers.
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

function section(title) {
  console.log(`\n${title}`);
}

// ---------------------------------------------------------------------
// Harness
// ---------------------------------------------------------------------

const db = await new PGlite({ extensions: { citext, pg_trgm, pgcrypto } });

/** Act as a signed-in user: PostgREST sets exactly these two things. */
async function asUser(id) {
  await db.exec('reset role;');
  await db.query('select set_config($1, $2, false)', ['request.jwt.claim.sub', id]);
  await db.exec('set role authenticated;');
}

/** Act as an unauthenticated visitor. */
async function asAnon() {
  await db.exec('reset role;');
  await db.query('select set_config($1, $2, false)', ['request.jwt.claim.sub', '']);
  await db.exec('set role anon;');
}

/** Drop back to superuser, for setup and for inspecting ground truth. */
async function asAdmin() {
  await db.exec('reset role;');
  await db.query('select set_config($1, $2, false)', ['request.jwt.claim.sub', '']);
}

/**
 * Assert an operation was refused.
 *
 * RLS refuses in two different ways and both count:
 *   - a write that violates a WITH CHECK clause raises an error;
 *   - a read or an update filtered by a USING clause silently returns
 *     no rows. That is why every mutation below uses RETURNING, so the
 *     "zero rows" case is observable rather than invisible.
 */
async function expectDenied(name, sql, params = []) {
  try {
    const result = await db.query(sql, params);
    if (!result.rows || result.rows.length === 0) {
      return ok(name, 'no rows');
    }
    bad(
      name,
      `Expected refusal, but it SUCCEEDED: ${JSON.stringify(result.rows[0]).slice(0, 160)}`,
    );
  } catch (error) {
    ok(name, String(error.message).split('\n')[0].slice(0, 80));
  }
}

async function expectAllowed(name, sql, params = []) {
  try {
    const result = await db.query(sql, params);
    if (result.rows && result.rows.length === 0 && /returning/i.test(sql)) {
      return bad(name, 'Expected success but RLS filtered the row out (0 rows returned).');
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

// ---------------------------------------------------------------------
// Build the database
// ---------------------------------------------------------------------

console.log('\nWaitWallet · RLS verification (PGlite, no Docker)\n');
section('Schema');

try {
  await db.exec(await readFile(shimFile, 'utf8'));
  ok('Supabase environment shim applied');
} catch (error) {
  bad('Supabase environment shim applied', error.message);
  process.exit(1);
}

const migrations = (await readdir(migrationsDir)).filter((f) => f.endsWith('.sql')).sort();

for (const file of migrations) {
  try {
    await db.exec(await readFile(join(migrationsDir, file), 'utf8'));
    ok(`migration ${file}`);
  } catch (error) {
    bad(`migration ${file}`, error.message);
    console.log('\nCannot continue without a complete schema.\n');
    process.exit(1);
  }
}

// Supabase grants these to anon/authenticated. See the note in the shim:
// without them the tests would pass for the wrong reason.
await db.exec(`
  grant all on all tables    in schema public to anon, authenticated;
  grant all on all sequences in schema public to anon, authenticated;
  grant execute on all functions in schema public to anon, authenticated;
`);
ok('table privileges granted (so RLS is the only gate)');

try {
  await db.exec(await readFile(seedFile, 'utf8'));
  ok('seed.sql applied');
} catch (error) {
  bad('seed.sql applied', error.message);
}

// ---------------------------------------------------------------------
// Test users
// ---------------------------------------------------------------------
section('Users');

async function createUser(username) {
  const { rows } = await db.query(
    `insert into auth.users (email, raw_user_meta_data, email_confirmed_at)
     values ($1, jsonb_build_object('username', $2::text), now())
     returning id`,
    [`${username}@example.test`, username],
  );
  return rows[0].id;
}

await asAdmin();
const alice = await createUser('alice');
const bob = await createUser('bob');
const mallory = await createUser('mallory');

await expectEquals(
  'signing up creates exactly one profile per user',
  'select count(*)::int as count from public.profiles',
  { count: 3 },
);

await expectEquals(
  'the new-user trigger seeds preferences',
  'select count(*)::int as count from public.user_preferences',
  { count: 3 },
);

await expectEquals(
  'the new-user trigger seeds notification preferences',
  'select count(*)::int as count from public.notification_preferences',
  { count: 3 },
);

// ---------------------------------------------------------------------
section('Voting');
// ---------------------------------------------------------------------

await asUser(alice);
const created = await expectAllowed(
  'alice can create her own request',
  `insert into public.purchase_requests
     (author_id, title, price, currency, reason, closes_at)
   values (auth.uid(), 'RLS test headphones', 100, 'USD',
           'Testing row level security.', now() + interval '1 day')
   returning id`,
);
const requestId = created?.rows?.[0]?.id;

await expectDenied(
  'alice cannot author a request as someone else',
  `insert into public.purchase_requests
     (author_id, title, price, currency, reason, closes_at)
   values ($1, 'Forged', 10, 'USD', 'Forged request.', now() + interval '1 day')
   returning id`,
  [bob],
);

await expectDenied(
  'alice cannot vote on her own request',
  'select * from public.cast_vote($1, $2)',
  [requestId, 'buy'],
);

await asUser(bob);
await expectAllowed('bob can vote on the request', 'select * from public.cast_vote($1, $2)', [
  requestId,
  'buy',
]);

// Changing a vote must MOVE the tally, not add to it.
await expectAllowed('bob can change his vote', 'select * from public.cast_vote($1, $2)', [
  requestId,
  'wait',
]);

await asAdmin();
await expectEquals(
  'changing a vote moves the tally without double-counting',
  'select buy_votes, wait_votes from public.purchase_requests where id = $1',
  { buy_votes: 0, wait_votes: 1 },
  [requestId],
);

await expectEquals(
  'exactly one vote row exists per voter',
  'select count(*)::int as count from public.votes where request_id = $1 and voter_id = $2',
  { count: 1 },
  [requestId, bob],
);

await asUser(bob);
await expectDenied(
  'bob cannot INSERT into votes directly (no policy exists)',
  `insert into public.votes (request_id, voter_id, choice)
   values ($1, auth.uid(), 'buy') returning request_id`,
  [requestId],
);

await asUser(mallory);
await expectDenied(
  'mallory cannot forge a vote as bob',
  `insert into public.votes (request_id, voter_id, choice)
   values ($1, $2, 'buy') returning request_id`,
  [requestId, bob],
);

await asUser(bob);
await expectDenied(
  'bob cannot write the vote tallies directly',
  'update public.purchase_requests set buy_votes = 9999 where id = $1 returning buy_votes',
  [requestId],
);

await asAdmin();
await expectEquals(
  'the tallies survived that attempt unchanged',
  'select buy_votes from public.purchase_requests where id = $1',
  { buy_votes: 0 },
  [requestId],
);

// A request whose voting window has closed.
const closed = await db.query(
  `insert into public.purchase_requests
     (author_id, title, price, currency, reason, status, closes_at)
   values ($1, 'Closed request', 50, 'USD', 'Already finished.', 'closed',
           now() + interval '1 second')
   returning id`,
  [alice],
);
const closedId = closed.rows[0].id;

await asUser(bob);
await expectDenied(
  'nobody can vote on a closed request',
  'select * from public.cast_vote($1, $2)',
  [closedId, 'buy'],
);

await expectAllowed('bob can retract his own vote', 'select * from public.retract_vote($1)', [
  requestId,
]);

await asAdmin();
await expectEquals(
  'retracting a vote clears the tally',
  'select buy_votes, wait_votes from public.purchase_requests where id = $1',
  { buy_votes: 0, wait_votes: 0 },
  [requestId],
);

// ---------------------------------------------------------------------
section('Ownership');
// ---------------------------------------------------------------------

await asUser(mallory);
await expectDenied(
  "mallory cannot edit alice's request",
  "update public.purchase_requests set title = 'Hijacked' where id = $1 returning title",
  [requestId],
);

await expectDenied(
  "mallory cannot delete alice's request",
  'delete from public.purchase_requests where id = $1 returning id',
  [requestId],
);

await expectDenied(
  "mallory cannot record a decision on alice's request",
  'select public.record_decision($1, $2)',
  [requestId, 'purchased'],
);

await asUser(alice);
await expectAllowed(
  'alice can record her own decision',
  'select public.record_decision($1, $2) is not null as done',
  [requestId, 'not_purchased'],
);

await asUser(bob);
const comment = await expectAllowed(
  'bob can comment on a visible request',
  `insert into public.comments (request_id, author_id, body)
   values ($1, auth.uid(), 'A useful comment.') returning id`,
  [requestId],
);
const commentId = comment?.rows?.[0]?.id;

await asUser(mallory);
await expectDenied(
  "mallory cannot edit bob's comment",
  "update public.comments set body = 'Edited by someone else' where id = $1 returning body",
  [commentId],
);

await expectDenied(
  'mallory cannot inflate her own comment like count',
  'update public.comments set likes_count = 999 where id = $1 returning likes_count',
  [commentId],
);

// ---------------------------------------------------------------------
section('Private groups');
// ---------------------------------------------------------------------

await asUser(alice);
const group = await expectAllowed(
  'alice can create a private group',
  "select id from public.create_group('RLS private group', 'Members only', true)",
);
const groupId = group?.rows?.[0]?.id;

await expectEquals(
  'the creator is seeded as owner',
  'select role::text as role from public.group_members where group_id = $1 and user_id = $2',
  { role: 'owner' },
  [groupId, alice],
);

const groupRequest = await expectAllowed(
  'alice can post a group-only request',
  `insert into public.purchase_requests
     (author_id, title, price, currency, reason, visibility, group_id, closes_at)
   values (auth.uid(), 'Secret group purchase', 500, 'USD',
           'Only the group should see this.', 'group', $1, now() + interval '1 day')
   returning id`,
  [groupId],
);
const groupRequestId = groupRequest?.rows?.[0]?.id;

await asUser(mallory);
await expectDenied(
  'mallory cannot read the private group request',
  'select id from public.purchase_requests where id = $1',
  [groupRequestId],
);

await expectDenied(
  'mallory cannot vote on the private group request',
  'select * from public.cast_vote($1, $2)',
  [groupRequestId, 'buy'],
);

await expectDenied(
  'mallory cannot read the private group itself',
  'select id from public.groups where id = $1',
  [groupId],
);

await expectDenied(
  'mallory cannot add herself to the group',
  `insert into public.group_members (group_id, user_id, role)
   values ($1, auth.uid(), 'member') returning user_id`,
  [groupId],
);

await expectDenied(
  'mallory cannot mint an invitation to a group she is not in',
  'select id from public.create_group_invitation($1)',
  [groupId],
);

await expectDenied(
  'a bogus invite token is rejected',
  "select id from public.accept_group_invitation('not-a-real-token')",
);

await asUser(alice);
const invite = await expectAllowed(
  'alice can invite bob',
  'select token from public.create_group_invitation($1, $2)',
  [groupId, bob],
);
const token = invite?.rows?.[0]?.token;

await asUser(mallory);
await expectDenied(
  'mallory cannot redeem an invitation addressed to bob',
  'select id from public.accept_group_invitation($1)',
  [token],
);

await asUser(bob);
await expectAllowed(
  'bob can redeem his own invitation',
  'select id from public.accept_group_invitation($1)',
  [token],
);

await expectAllowed(
  'bob can now read the group request',
  'select id from public.purchase_requests where id = $1',
  [groupRequestId],
);

// Storage isolation for group-private requests (migration 0025)
const privateImagePath = `${alice}/${groupRequestId}/0.jpg`;
await asUser(alice);
await expectAllowed(
  'alice can upload an image for her private group request',
  `insert into storage.objects (bucket_id, name, owner)
   values ('request-images', $1, auth.uid()) returning name`,
  [privateImagePath],
);

await asUser(mallory);
await expectDenied(
  'mallory cannot read the image of a private group request (RLS on storage.objects)',
  'select name from storage.objects where name = $1 and bucket_id = $2',
  [privateImagePath, 'request-images'],
);

await asUser(bob);
await expectAllowed(
  'bob (group member) can read the image of the private group request',
  'select name from storage.objects where name = $1 and bucket_id = $2',
  [privateImagePath, 'request-images'],
);

// Public request image access (migration 0025 preserves public read)
const publicImagePath = `${alice}/${requestId}/0.jpg`;
await asUser(alice);
await expectAllowed(
  'alice can upload an image for her public request',
  `insert into storage.objects (bucket_id, name, owner)
   values ('request-images', $1, auth.uid()) returning name`,
  [publicImagePath],
);

await asUser(mallory);
await expectAllowed(
  'mallory can read the image of a public request',
  'select name from storage.objects where name = $1 and bucket_id = $2',
  [publicImagePath, 'request-images'],
);

await asAnon();
await expectAllowed(
  'an unauthenticated visitor can read the image of a public request',
  'select name from storage.objects where name = $1 and bucket_id = $2',
  [publicImagePath, 'request-images'],
);

// Cross-user storage intrusion prevention
await asUser(mallory);
await expectDenied(
  'mallory cannot upload an image into alice folder',
  `insert into storage.objects (bucket_id, name, owner)
   values ('request-images', $1, auth.uid()) returning name`,
  [`${alice}/${groupRequestId}/mallory-evil.jpg`],
);

await expectDenied(
  'mallory cannot delete alice image',
  'delete from storage.objects where name = $1 and bucket_id = $2 returning name',
  [privateImagePath, 'request-images'],
);

await expectDenied(
  'the owner cannot simply leave the group',
  'delete from public.group_members where group_id = $1 and user_id = $2 returning user_id',
  [groupId, alice],
);

// ---------------------------------------------------------------------
section('Privilege escalation');
// ---------------------------------------------------------------------

await asUser(mallory);
await expectDenied(
  'mallory cannot grant herself a role by inserting',
  `insert into public.user_roles (user_id, role)
   values (auth.uid(), 'super_admin') returning role`,
);

await expectDenied(
  'mallory cannot grant herself a role via the RPC',
  'select public.grant_role(auth.uid(), $1)',
  ['super_admin'],
);

await expectDenied(
  'mallory cannot moderate content',
  'select public.moderate_content($1, $2, $3)',
  ['request', requestId, 'remove'],
);

await expectDenied('mallory cannot read the audit log', 'select id from public.audit_logs limit 1');

/**
 * These two need care. The guard trigger does not REFUSE the update —
 * it lets it through and quietly puts the protected columns back. So
 * "a row came back" proves nothing; the assertion has to be that the
 * VALUE did not move. Seed a distinctive value first, otherwise the
 * reverted value matches what you tried to write and the test passes
 * for the wrong reason.
 */
await asAdmin();
await db.query('update public.profiles set is_suspended = true, reputation = 42 where id = $1', [
  mallory,
]);

await asUser(mallory);
await db
  .query('update public.profiles set is_suspended = false where id = auth.uid()')
  .catch(() => {});
await db
  .query('update public.profiles set reputation = 9999 where id = auth.uid()')
  .catch(() => {});

await asAdmin();
await expectEquals(
  'mallory cannot clear her own suspension (trigger reverts it)',
  'select is_suspended from public.profiles where id = $1',
  { is_suspended: true },
  [mallory],
);

await expectEquals(
  'mallory cannot inflate her own reputation (trigger reverts it)',
  'select reputation from public.profiles where id = $1',
  { reputation: 42 },
  [mallory],
);

await asUser(mallory);
await expectAllowed(
  'but mallory can still edit her own bio',
  "update public.profiles set bio = 'Thinking twice.' where id = auth.uid() returning bio",
);

await asAdmin();
await db.query(`insert into public.user_roles (user_id, role) values ($1, 'super_admin')`, [alice]);

await asUser(alice);
await expectAllowed('a super admin can grant a role', 'select public.grant_role($1, $2)', [
  bob,
  'moderator',
]);

await expectDenied('the last super admin cannot be revoked', 'select public.revoke_role($1, $2)', [
  alice,
  'super_admin',
]);

await asUser(bob);
await expectAllowed(
  'a moderator can hide a reported request',
  'select public.moderate_content($1, $2, $3)',
  ['request', requestId, 'hide'],
);

await expectDenied('a moderator cannot grant roles', 'select public.grant_role($1, $2)', [
  mallory,
  'moderator',
]);

// ---------------------------------------------------------------------
section('Privacy');
// ---------------------------------------------------------------------

await asUser(mallory);
await expectDenied(
  "mallory cannot read bob's notifications",
  'select id from public.notifications where user_id = $1',
  [bob],
);

await expectDenied(
  "mallory cannot read bob's wishlist",
  'select request_id from public.saved_requests where user_id = $1',
  [bob],
);

await expectDenied(
  "mallory cannot read bob's block list",
  'select blocked_id from public.blocks where blocker_id = $1',
  [bob],
);

await expectDenied(
  'mallory cannot write a notification to another user',
  `insert into public.notifications (user_id, type, title)
   values ($1, 'system', 'Spam') returning id`,
  [bob],
);

// Blocking is symmetric.
await asUser(alice);
await db.query('insert into public.blocks (blocker_id, blocked_id) values (auth.uid(), $1)', [
  mallory,
]);

const publicRequest = await db.query(
  `insert into public.purchase_requests
     (author_id, title, price, currency, reason, closes_at)
   values ($1, 'Visible to all', 20, 'USD', 'Public.', now() + interval '1 day')
   returning id`,
  [alice],
);
const publicId = publicRequest.rows[0].id;

await asUser(mallory);
await expectDenied(
  "a blocked user cannot see the blocker's public request",
  'select id from public.purchase_requests where id = $1',
  [publicId],
);

await asUser(bob);
await expectAllowed(
  'an unrelated user can still see that public request',
  'select id from public.purchase_requests where id = $1',
  [publicId],
);

await asAnon();
await expectAllowed(
  'an anonymous visitor can read a public request',
  'select id from public.purchase_requests where id = $1',
  [publicId],
);

await expectDenied(
  'an anonymous visitor cannot post',
  `insert into public.purchase_requests
     (author_id, title, price, currency, reason, closes_at)
   values ($1, 'Anon post', 1, 'USD', 'Nope.', now() + interval '1 day')
   returning id`,
  [alice],
);

await expectDenied('an anonymous visitor cannot vote', 'select * from public.cast_vote($1, $2)', [
  publicId,
  'buy',
]);

// ---------------------------------------------------------------------
section('Game and achievement integrity');
// ---------------------------------------------------------------------

await asUser(mallory);
await expectDenied(
  'mallory cannot post an arbitrary game score',
  `insert into public.game_scores (user_id, score, rounds_played)
   values (auth.uid(), 500, 5) returning score`,
);

await expectDenied(
  'mallory cannot award herself an achievement',
  `insert into public.user_achievements (user_id, achievement_id)
   select auth.uid(), id from public.achievements limit 1 returning achievement_id`,
);

await expectDenied(
  'mallory cannot edit the game answer key',
  'update public.price_games set actual_price = 1 returning id',
);

// The legitimate path still works, and scores the run server-side.
const roundsResult = await db.query(
  `select jsonb_agg(jsonb_build_object('game_id', id, 'guess', actual_price)) as rounds
   from (select id, actual_price from public.price_games where is_active limit 3) s`,
);
const perfectRounds = roundsResult.rows[0].rounds;

if (perfectRounds) {
  const run = await expectAllowed(
    'a legitimate run is scored by the server',
    'select score, rounds_played from public.submit_game_run($1::jsonb, false)',
    [JSON.stringify(perfectRounds)],
  );
  const score = run?.rows?.[0]?.score;
  if (score === 300) ok('exact guesses score the maximum (300 for 3 rounds)');
  else if (score !== undefined) bad('exact guesses score the maximum', `got ${score}`);
}

// ---------------------------------------------------------------------
section('Suggested alternatives');
// ---------------------------------------------------------------------

/**
 * This section needs its own request. By now `requestId` has been
 * hidden by the moderation test and alice has blocked mallory, so
 * can_view_request() correctly returns false for it — the assertions
 * below would fail for reasons that have nothing to do with
 * alternatives.
 */
await asUser(bob);
const altRequest = await expectAllowed(
  'a fresh, visible request to hang suggestions off',
  `insert into public.purchase_requests
     (author_id, title, price, currency, reason, closes_at)
   values (auth.uid(), 'Something to suggest alternatives for', 300, 'USD',
           'Testing the alternatives flow.', now() + interval '1 day')
   returning id`,
);
const altRequestId = altRequest?.rows?.[0]?.id;

await asUser(mallory);
const suggestion = await expectAllowed(
  'anyone who can see a request may suggest an alternative',
  `insert into public.purchase_alternatives (request_id, suggested_by, title, price, currency)
   values ($1, auth.uid(), 'Refurbished, one year old', 120, 'USD')
   returning id`,
  [altRequestId],
);
const altId = suggestion?.rows?.[0]?.id;

await expectDenied(
  'a suggestion cannot be attributed to someone else',
  `insert into public.purchase_alternatives (request_id, suggested_by, title)
   values ($1, $2, 'Forged suggestion') returning id`,
  [altRequestId, alice],
);

await asUser(bob);
await expectAllowed(
  'another user can upvote it',
  `insert into public.alternative_upvotes (alternative_id, user_id)
   values ($1, auth.uid()) returning alternative_id`,
  [altId],
);

await expectDenied(
  'the same person cannot upvote twice (primary key)',
  `insert into public.alternative_upvotes (alternative_id, user_id)
   values ($1, auth.uid()) returning alternative_id`,
  [altId],
);

await expectDenied(
  'nobody can upvote on another user behalf',
  `insert into public.alternative_upvotes (alternative_id, user_id)
   values ($1, $2) returning alternative_id`,
  [altId, alice],
);

await asAdmin();
await expectEquals(
  'the upvote counter is maintained by trigger',
  'select upvotes from public.purchase_alternatives where id = $1',
  { upvotes: 1 },
  [altId],
);

/**
 * The guard trigger REVERTS rather than refusing, so the update
 * returns a row and "no rows" proves nothing. Assert the value.
 */
await asUser(mallory);
await db
  .query('update public.purchase_alternatives set upvotes = 999 where id = $1', [altId])
  .catch(() => {});

await asAdmin();
await expectEquals(
  'even the suggester cannot write the upvote count by hand',
  'select upvotes from public.purchase_alternatives where id = $1',
  { upvotes: 1 },
  [altId],
);

/**
 * A plain user, deliberately. alice and bob both hold staff roles by
 * this point in the suite, and the delete policy allows is_admin() -
 * so using either of them would test the admin path, not the "someone
 * else's content" path.
 */
const stranger = await createUser('stranger');
await asUser(stranger);
await expectDenied(
  "a plain user cannot delete someone else's suggestion",
  'delete from public.purchase_alternatives where id = $1 returning id',
  [altId],
);

await asUser(bob);
await expectAllowed(
  'but a voter can withdraw their own upvote',
  'delete from public.alternative_upvotes where alternative_id = $1 and user_id = auth.uid() returning alternative_id',
  [altId],
);

await asAdmin();
await expectEquals(
  'withdrawing decrements the counter',
  'select upvotes from public.purchase_alternatives where id = $1',
  { upvotes: 0 },
  [altId],
);

// ---------------------------------------------------------------------
section('Account deletion');
// ---------------------------------------------------------------------

/**
 * Regression guard for migration 0020.
 *
 * The owner-protection rule used to live in a BEFORE DELETE trigger,
 * which cannot tell "the user pressed Leave" from "a foreign key is
 * cascading". Deleting a profile cascades to groups and then to
 * group_members, the trigger fired on those rows, and the whole
 * statement aborted — so anyone who owned a group could never delete
 * their account. The rule now lives in the DELETE policy, which
 * cascades bypass.
 */
await asAdmin();
const quitterId = await createUser('quitter');

await asUser(quitterId);
const ownedGroup = await expectAllowed(
  'a user can create a group they own',
  "select id from public.create_group('Group they own', null, true)",
);

await expectDenied(
  'the owner still cannot leave their own group',
  'delete from public.group_members where group_id = $1 and user_id = auth.uid() returning user_id',
  [ownedGroup?.rows?.[0]?.id],
);

await expectAllowed(
  'a group owner can still delete their account',
  'select public.delete_account()',
);

await asAdmin();
await expectEquals(
  'deleting the account removed their profile',
  'select count(*)::int as count from public.profiles where id = $1',
  { count: 0 },
  [quitterId],
);

await expectEquals(
  'and the group they owned cascaded away with it',
  'select count(*)::int as count from public.groups where owner_id = $1',
  { count: 0 },
  [quitterId],
);

// ---------------------------------------------------------------------
section('Constraints and triggers');
// ---------------------------------------------------------------------

// Run this one as a privileged connection on purpose. As a normal user
// the INSERT policy rejects it first (is_group_member(null) is false),
// so the assertion would pass without the CHECK constraint ever being
// consulted — green for the wrong reason.
await asAdmin();
await expectDenied(
  'a group-visible request must name a group (CHECK constraint, RLS bypassed)',
  `insert into public.purchase_requests
     (author_id, title, price, currency, reason, visibility, closes_at)
   values ($1, 'Bad group post', 10, 'USD', 'No group id.', 'group',
           now() + interval '1 day')
   returning id`,
  [bob],
);

await asUser(bob);
await expectDenied(
  'a normal user is refused that same insert by RLS',
  `insert into public.purchase_requests
     (author_id, title, price, currency, reason, visibility, closes_at)
   values (auth.uid(), 'Bad group post', 10, 'USD', 'No group id.', 'group',
           now() + interval '1 day')
   returning id`,
);

await expectDenied(
  'a negative price is rejected',
  `insert into public.purchase_requests
     (author_id, title, price, currency, reason, closes_at)
   values (auth.uid(), 'Negative', -5, 'USD', 'Nope.', now() + interval '1 day')
   returning id`,
);

await expectDenied(
  'a closing time in the past is rejected',
  `insert into public.purchase_requests
     (author_id, title, price, currency, reason, closes_at)
   values (auth.uid(), 'Past', 5, 'USD', 'Nope.', now() - interval '1 day')
   returning id`,
);

await expectDenied(
  'you cannot follow yourself',
  'insert into public.follows (follower_id, followee_id) values (auth.uid(), auth.uid()) returning follower_id',
);

await asAdmin();
await expectEquals(
  'comment counts are maintained by trigger',
  'select comments_count from public.purchase_requests where id = $1',
  { comments_count: 1 },
  [requestId],
);

await expectEquals(
  'the audit log recorded the privileged actions',
  "select count(*)::int as count from public.audit_logs where action like 'role.%'",
  { count: 1 },
);

await expectEquals(
  'every table in public has RLS enabled',
  `select count(*)::int as count
   from pg_tables
   where schemaname = 'public' and not rowsecurity`,
  { count: 0 },
);

// ---------------------------------------------------------------------
console.log(`\n${passed} passed, ${failed} failed\n`);

if (failed > 0) {
  console.log('Failures:');
  for (const f of failures) console.log(`  - ${f.name}\n      ${f.detail ?? ''}`);
  console.log('');
}

// Set the code rather than calling process.exit(): an immediate exit
// while PGlite's WASM worker is still tearing down trips a libuv
// assertion on Windows.
process.exitCode = failed === 0 ? 0 : 1;
await db.close();
