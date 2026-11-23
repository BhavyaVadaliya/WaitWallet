#!/usr/bin/env node
/**
 * WaitWallet · voting edge cases, with multiple users
 * =====================================================================
 *   npm run test:voting
 *
 * Runs the real migrations on an in-process Postgres (PGlite) and then
 * tries every way a vote could go wrong, as six different users.
 *
 * Voting is the one thing in this app that absolutely must not be
 * wrong: it is the product. A duplicate vote, a tally that drifts, or
 * an author who can vote for their own purchase makes every number on
 * every screen meaningless.
 *
 * This file deliberately overlaps a little with rls-local.mjs. That
 * suite proves the policies are sound in general; this one hammers one
 * feature until it breaks.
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

async function asAnon() {
  await db.exec('reset role;');
  await db.query('select set_config($1, $2, false)', ['request.jwt.claim.sub', '']);
  await db.exec('set role anon;');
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

/** Ground truth, read as superuser so no policy can colour the answer. */
async function truth(sql, params = []) {
  await asAdmin();
  const result = await db.query(sql, params);
  return result.rows[0] ?? null;
}

// ---------------------------------------------------------------------
// Build
// ---------------------------------------------------------------------
console.log('\nWaitWallet · voting edge cases (PGlite, no Docker)\n');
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
`);
ok(`schema built — ${migrations.length} migrations`);

// ---------------------------------------------------------------------
// Six users
// ---------------------------------------------------------------------
const users = {};
for (const name of ['author', 'alice', 'bob', 'carol', 'dave', 'outsider']) {
  await asAdmin();
  const { rows } = await db.query(`insert into auth.users (email) values ($1) returning id`, [
    `${name}@test.local`,
  ]);
  users[name] = rows[0].id;
  await db.query(`update public.profiles set username = $2 where id = $1`, [rows[0].id, name]);
}
ok(`six users created — ${Object.keys(users).join(', ')}`);

const categoryId = (await truth(`select id from public.categories limit 1`)).id;

async function makeRequest(authorId, overrides = {}) {
  await asAdmin();
  const { rows } = await db.query(
    `insert into public.purchase_requests
       (author_id, title, price, currency, reason, category_id, urgency,
        visibility, blind_voting, status, closes_at, group_id)
     values ($1, $2, 299, 'USD', 'Because the old one broke.', $3, 'medium',
             $4, $5, $6, $7, $8)
     returning id`,
    [
      authorId,
      overrides.title ?? 'A thing worth voting on',
      categoryId,
      overrides.visibility ?? 'public',
      overrides.blind ?? false,
      overrides.status ?? 'open',
      overrides.closesAt ?? new Date(Date.now() + 86_400_000).toISOString(),
      overrides.groupId ?? null,
    ],
  );
  return rows[0].id;
}

// =====================================================================
section('Who may vote at all');
// =====================================================================
const req = await makeRequest(users.author);

await asAnon();
await expectDenied(
  'a signed-out visitor cannot vote',
  `select * from public.cast_vote($1, 'buy')`,
  [req],
);

await asUser(users.author);
await expectDenied(
  'the author cannot vote on their own request',
  `select * from public.cast_vote($1, 'buy')`,
  [req],
);

await asUser(users.alice);
await expectAllowed('a different user can vote BUY', `select * from public.cast_vote($1, 'buy')`, [
  req,
]);

// =====================================================================
section('Duplicate votes');
// =====================================================================
await asUser(users.alice);
await expectAllowed(
  'voting again with the same choice is accepted',
  `select * from public.cast_vote($1, 'buy')`,
  [req],
);

await expectEquals(
  'but it did NOT create a second vote row',
  `select count(*)::int as votes from public.votes where request_id = $1 and voter_id = $2`,
  { votes: 1 },
  [req, users.alice],
);

await expectEquals(
  'and the tally still reads one',
  `select buy_votes, wait_votes from public.purchase_requests where id = $1`,
  { buy_votes: 1, wait_votes: 0 },
  [req],
);

await expectEquals(
  'a repeat of the same choice is not reported as a change',
  `select changed from public.cast_vote($1, 'buy')`,
  { changed: false },
  [req],
);

// =====================================================================
section('Changing a vote');
// =====================================================================
await asUser(users.alice);
await expectEquals(
  'alice switches BUY to WAIT and it is reported as a change',
  `select buy_votes, wait_votes, changed from public.cast_vote($1, 'wait')`,
  { buy_votes: 0, wait_votes: 1, changed: true },
  [req],
);

await expectEquals(
  'one side went down as the other went up — still one row',
  `select count(*)::int as votes from public.votes where request_id = $1`,
  { votes: 1 },
  [req],
);

await expectEquals(
  'the stored tally matches',
  `select buy_votes, wait_votes from public.purchase_requests where id = $1`,
  { buy_votes: 0, wait_votes: 1 },
  [req],
);

// =====================================================================
section('The votes table is not writable directly');
// =====================================================================
await asUser(users.bob);
await expectDenied(
  'a client cannot INSERT a vote, bypassing every rule in cast_vote',
  `insert into public.votes (request_id, voter_id, choice)
   values ($1, $2, 'buy') returning request_id`,
  [req, users.bob],
);

await expectDenied(
  'the author cannot insert a vote for themselves either',
  `insert into public.votes (request_id, voter_id, choice)
   values ($1, $2, 'buy') returning request_id`,
  [req, users.author],
);

await asUser(users.alice);
await expectDenied(
  'alice cannot UPDATE her own vote row directly',
  `update public.votes set choice = 'buy' where request_id = $1 and voter_id = $2
   returning choice`,
  [req, users.alice],
);

await expectDenied(
  'alice cannot DELETE her own vote row directly',
  `delete from public.votes where request_id = $1 and voter_id = $2 returning choice`,
  [req, users.alice],
);

await expectDenied(
  'nobody can write the tally by hand',
  `update public.purchase_requests set buy_votes = 999 where id = $1 returning buy_votes`,
  [req],
);

// The guard trigger REVERTS rather than refuses, so "no rows" above is
// not proof on its own. Check the number did not actually move.
await expectEquals(
  'and the tally really did not move',
  `select buy_votes from public.purchase_requests where id = $1`,
  { buy_votes: 0 },
  [req],
);

// =====================================================================
section('Retracting');
// =====================================================================
await asUser(users.alice);
await expectEquals(
  'alice retracts her vote and the tally empties',
  `select buy_votes, wait_votes, total_votes from public.retract_vote($1)`,
  { buy_votes: 0, wait_votes: 0, total_votes: 0 },
  [req],
);

await expectEquals(
  'her vote row is gone',
  `select count(*)::int as votes from public.votes where request_id = $1`,
  { votes: 0 },
  [req],
);

await expectEquals(
  'retracting again is harmless rather than an error',
  `select total_votes from public.retract_vote($1)`,
  { total_votes: 0 },
  [req],
);

await expectAllowed(
  'and she can vote again afterwards',
  `select * from public.cast_vote($1, 'buy')`,
  [req],
);

// =====================================================================
section('Accurate tallies with several voters');
// =====================================================================
const tallyReq = await makeRequest(users.author, { title: 'Five voters' });

for (const [name, choice] of [
  ['alice', 'buy'],
  ['bob', 'buy'],
  ['carol', 'buy'],
  ['dave', 'wait'],
  ['outsider', 'wait'],
]) {
  await asUser(users[name]);
  await db.query(`select * from public.cast_vote($1, $2)`, [tallyReq, choice]);
}

await expectEquals(
  'three BUY and two WAIT are counted exactly',
  `select buy_votes, wait_votes from public.purchase_requests where id = $1`,
  { buy_votes: 3, wait_votes: 2 },
  [tallyReq],
);

await expectEquals(
  'the row count agrees with the counters — no drift',
  `select
     (select count(*)::int from public.votes where request_id = $1) as rows,
     (select buy_votes + wait_votes from public.purchase_requests where id = $1) as counter`,
  { rows: 5, counter: 5 },
  [tallyReq],
);

// Corrupt the counter behind everyone's back, then vote. Because
// cast_vote recomputes from the votes table rather than applying a
// delta, the next vote should repair it.
await asAdmin();
await db.query(`select set_config('waitwallet.tally_write', 'on', true)`);
await db.query(`update public.purchase_requests set buy_votes = 77 where id = $1`, [tallyReq]);
await db.query(`select set_config('waitwallet.tally_write', 'off', true)`);
await asUser(users.dave);
await db.query(`select * from public.cast_vote($1, 'buy')`, [tallyReq]);
await expectEquals(
  'a corrupted counter heals on the next vote',
  `select buy_votes, wait_votes from public.purchase_requests where id = $1`,
  { buy_votes: 4, wait_votes: 1 },
  [tallyReq],
);

// =====================================================================
section('Closed and expired requests');
// =====================================================================
const closedReq = await makeRequest(users.author, { title: 'Already closed', status: 'closed' });
await asUser(users.alice);
await expectDenied(
  'nobody can vote on a closed request',
  `select * from public.cast_vote($1, 'buy')`,
  [closedReq],
);
await expectDenied('nor retract a vote on one', `select * from public.retract_vote($1)`, [
  closedReq,
]);

// Still flagged `open`, but the clock has run out. The sweeper that
// flips the status runs on a schedule, so there is always a window
// where these two disagree — cast_vote must check the clock as well.
const expiredReq = await makeRequest(users.author, { title: 'Expired' });
await asAdmin();
await db.query(
  `update public.purchase_requests
      set created_at = timezone('utc', now()) - interval '2 days',
          closes_at  = timezone('utc', now()) - interval '1 minute'
    where id = $1`,
  [expiredReq],
);
await asUser(users.alice);
await expectDenied(
  'a request past its closing time is closed even if the status says open',
  `select * from public.cast_vote($1, 'buy')`,
  [expiredReq],
);

// =====================================================================
section('Voting on what you cannot see');
// =====================================================================
await asAdmin();
const { rows: groupRows } = await db.query(
  `insert into public.groups (name, owner_id, is_private)
   values ('Private circle', $1, true) returning id`,
  [users.author],
);
const groupId = groupRows[0].id;
const groupReq = await makeRequest(users.author, {
  title: 'Group only',
  visibility: 'group',
  groupId,
});

await asUser(users.outsider);
await expectDenied(
  'a non-member cannot vote on a private group request',
  `select * from public.cast_vote($1, 'buy')`,
  [groupReq],
);

await asAdmin();
await db.query(
  `insert into public.group_members (group_id, user_id, role) values ($1, $2, 'member')`,
  [groupId, users.bob],
);
await asUser(users.bob);
await expectAllowed('but a member of that group can', `select * from public.cast_vote($1, 'buy')`, [
  groupReq,
]);

// Blocking cuts visibility, and therefore voting, both ways.
await asUser(users.author);
await db.query(`insert into public.blocks (blocker_id, blocked_id) values ($1, $2)`, [
  users.author,
  users.carol,
]);
const blockedReq = await makeRequest(users.author, { title: 'After the block' });
await asUser(users.carol);
await expectDenied(
  'a blocked user cannot vote on the blocker’s request',
  `select * from public.cast_vote($1, 'buy')`,
  [blockedReq],
);

// =====================================================================
section('Vote reasons');
// =====================================================================
await asUser(users.alice);
await expectAllowed(
  'a vote can carry a written reason',
  `select * from public.cast_vote($1, 'wait', 'Wait for the sales in January.')`,
  [tallyReq],
);

await expectDenied(
  'a reason over 500 characters is refused',
  `select * from public.cast_vote($1, 'buy', $2)`,
  [tallyReq, 'x'.repeat(501)],
);

await expectEquals(
  'the refused reason did not overwrite the stored one',
  `select choice, left(reason, 10) as reason from public.votes
   where request_id = $1 and voter_id = $2`,
  { choice: 'wait', reason: 'Wait for t' },
  [tallyReq, users.alice],
);

// =====================================================================
section('Blind voting is enforced by the database, not the interface');
// =====================================================================
const blindReq = await makeRequest(users.author, { title: 'Blind vote', blind: true });

await asUser(users.alice);
await db.query(`select * from public.cast_vote($1, 'buy')`, [blindReq]);
await asUser(users.bob);
await db.query(`select * from public.cast_vote($1, 'wait')`, [blindReq]);

// carol is blocked by the author, so use dave as the curious non-voter.
await asUser(users.dave);

await expectEquals(
  'a non-voter sees a tally of zero on the request row',
  `select buy_votes, wait_votes from public.purchase_requests where id = $1`,
  { buy_votes: 0, wait_votes: 0 },
  [blindReq],
);

await expectEquals(
  'and cannot count the individual votes either',
  `select count(*)::int as visible from public.votes where request_id = $1`,
  { visible: 0 },
  [blindReq],
);

await expectEquals(
  'nor read the hidden tally table',
  `select count(*)::int as visible from public.blind_tallies where request_id = $1`,
  { visible: 0 },
  [blindReq],
);

await expectDenied(
  'nor forge a tally of their own',
  `insert into public.blind_tallies (request_id, buy_votes, wait_votes)
   values ($1, 99, 0)
   on conflict (request_id) do update set buy_votes = 99
   returning buy_votes`,
  [blindReq],
);

// Ground truth: the numbers DO exist, they are simply not readable.
// Read as superuser - as dave this would be checking the wrong thing.
await asAdmin();
await expectEquals(
  'the real tally is being kept, out of sight',
  `select buy_votes, wait_votes from public.blind_tallies where request_id = $1`,
  { buy_votes: 1, wait_votes: 1 },
  [blindReq],
);

await asUser(users.alice);
await expectEquals(
  'someone who has voted sees the hidden tally',
  `select buy_votes, wait_votes from public.blind_tallies where request_id = $1`,
  { buy_votes: 1, wait_votes: 1 },
  [blindReq],
);

await expectEquals(
  'and can see the other votes',
  `select count(*)::int as visible from public.votes where request_id = $1`,
  { visible: 2 },
  [blindReq],
);

await asUser(users.author);
await expectEquals(
  'the author sees their own results without having voted',
  `select buy_votes, wait_votes from public.blind_tallies where request_id = $1`,
  { buy_votes: 1, wait_votes: 1 },
  [blindReq],
);

// Dave votes, and the curtain lifts for him.
await asUser(users.dave);
await db.query(`select * from public.cast_vote($1, 'buy')`, [blindReq]);
await expectEquals(
  'once dave votes, he sees the tally — including his own vote',
  `select buy_votes, wait_votes from public.blind_tallies where request_id = $1`,
  { buy_votes: 2, wait_votes: 1 },
  [blindReq],
);

await expectEquals(
  'the public columns are still zero while it is open',
  `select buy_votes, wait_votes from public.purchase_requests where id = $1`,
  { buy_votes: 0, wait_votes: 0 },
  [blindReq],
);

// Close it and the result becomes public.
await asAdmin();
await db.query(`update public.purchase_requests set status = 'closed' where id = $1`, [blindReq]);

await asUser(users.outsider);
await expectEquals(
  'closing publishes the tally onto the request for everyone',
  `select buy_votes, wait_votes from public.purchase_requests where id = $1`,
  { buy_votes: 2, wait_votes: 1 },
  [blindReq],
);

await expectEquals(
  'and the individual votes become readable too',
  `select count(*)::int as visible from public.votes where request_id = $1`,
  { visible: 3 },
  [blindReq],
);

// A blind request that expires on the clock, without the sweeper having
// run, must also reveal — otherwise the result could stay hidden for
// however long the schedule takes.
const blindExpired = await makeRequest(users.author, { title: 'Blind, expired', blind: true });
await asUser(users.alice);
await db.query(`select * from public.cast_vote($1, 'buy')`, [blindExpired]);
await asAdmin();
await db.query(
  `update public.purchase_requests
      set created_at = timezone('utc', now()) - interval '2 days',
          closes_at  = timezone('utc', now()) - interval '1 minute'
    where id = $1`,
  [blindExpired],
);
await asUser(users.outsider);
await expectEquals(
  'a blind request past its closing time reveals even before the sweeper runs',
  `select count(*)::int as visible from public.votes where request_id = $1`,
  { visible: 1 },
  [blindExpired],
);

// =====================================================================
section('Non-blind requests are unaffected');
// =====================================================================
await asUser(users.outsider);
await expectEquals(
  'an ordinary request still shows its tally to anyone',
  `select buy_votes, wait_votes from public.purchase_requests where id = $1`,
  // alice switched from buy to wait when she added a reason, above.
  { buy_votes: 3, wait_votes: 2 },
  [tallyReq],
);

await expectAllowed(
  'and its individual votes are still readable',
  `select choice from public.votes where request_id = $1 limit 1`,
  [tallyReq],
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
