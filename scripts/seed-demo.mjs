#!/usr/bin/env node
/**
 * Create demo accounts and a feed full of realistic content.
 *
 *   npm run seed:demo          create
 *   npm run seed:demo -- --clean   remove everything it made
 *
 * For looking at the UI with real data in it, and for trying flows by
 * hand. Every account it creates uses the `demo-` email prefix so
 * --clean can find them again.
 *
 * Reads .env.test.local. DEVELOPMENT PROJECTS ONLY — it writes users
 * and posts.
 */

import { createClient } from '@supabase/supabase-js';

const URL = process.env.SUPABASE_URL;
const SERVICE = process.env.SUPABASE_SERVICE_ROLE_KEY;
const ANON = process.env.SUPABASE_ANON_KEY;

if (!URL || !SERVICE || !ANON) {
  console.error('Missing env. Fill in .env.test.local — see .env.test.example.');
  process.exit(2);
}

const admin = createClient(URL, SERVICE, { auth: { persistSession: false } });
const clean = process.argv.includes('--clean');

const PASSWORD = 'demo-password-12345';

const PEOPLE = [
  { username: 'thriftyowl', name: 'Robin Vale', bio: 'Thinks twice. Usually.' },
  { username: 'marawants', name: 'Mara Quinn', bio: 'Recovering impulse buyer.' },
  { username: 'devonbuys', name: 'Devon Okafor', bio: 'Gear nerd on a budget.' },
  { username: 'samsaves', name: 'Sam Lindqvist', bio: 'Saving for a boat. Slowly.' },
];

const REQUESTS = [
  {
    by: 0,
    cat: 'technology',
    title: 'Noise-cancelling headphones for the commute',
    price: 279,
    urgency: 'medium',
    blind: false,
    reason:
      'My old pair started crackling and I am on a train 90 minutes a day. These are the ones everyone recommends but it is a lot of money for something I might lose.',
    alt: 'Repairing the old pair for about 40',
  },
  {
    by: 1,
    cat: 'home',
    title: 'Espresso machine instead of the daily café run',
    price: 449,
    urgency: 'low',
    blind: true,
    reason:
      'I spend roughly 4 a day on coffee. In theory this pays for itself in four months. In practice I am worried it becomes an ornament.',
    alt: 'A 25 stovetop moka pot',
  },
  {
    by: 2,
    cat: 'fitness',
    title: 'Adjustable dumbbell set for the spare room',
    price: 329,
    urgency: 'low',
    blind: false,
    reason:
      'Gym membership is 40 a month and I go maybe twice. The spare room is empty. I have said this before about a yoga mat.',
    alt: 'Keep paying for the gym I do not attend',
  },
  {
    by: 3,
    cat: 'travel',
    title: 'Carry-on suitcase before the trip next month',
    price: 179,
    urgency: 'high',
    blind: false,
    reason:
      'The zip on my current one failed halfway through the last trip. I need something before the 14th and I would rather buy once.',
    alt: 'Borrowing my brother’s, which is enormous',
  },
  {
    by: 0,
    cat: 'gaming',
    title: 'Current-gen console, mostly for two games',
    price: 499,
    urgency: 'low',
    blind: true,
    reason:
      'There are exactly two exclusives I want to play. That is 250 a game, which sounds ridiculous when I write it down.',
    alt: 'Waiting for a bundle at Christmas',
  },
  {
    by: 1,
    cat: 'fashion',
    title: 'A proper winter coat that will last a decade',
    price: 380,
    urgency: 'medium',
    blind: false,
    reason:
      'I have bought a 90 coat every other winter for six years. Doing the maths, the expensive one is cheaper. Talk me out of it.',
    alt: 'Another cheap coat',
  },
  {
    by: 2,
    cat: 'technology',
    title: 'Mechanical keyboard for working from home',
    price: 159,
    urgency: 'low',
    blind: false,
    reason:
      'I type all day and my current keyboard is the one that came with the computer. This feels like a justification I have constructed backwards.',
    alt: 'The free keyboard that works fine',
  },
  {
    by: 3,
    cat: 'home',
    title: 'Robot vacuum because of the dog',
    price: 229,
    urgency: 'medium',
    blind: false,
    reason: 'Hair everywhere, every single day. I vacuum four times a week and resent all of it.',
    alt: 'Continuing to resent it',
  },
];

async function findDemoUsers() {
  const { data } = await admin.auth.admin.listUsers();
  return (data?.users ?? []).filter((u) => (u.email ?? '').startsWith('demo-'));
}

if (clean) {
  const users = await findDemoUsers();
  console.log(`\nRemoving ${users.length} demo account(s) and everything they own...\n`);
  for (const u of users) {
    const { error } = await admin.auth.admin.deleteUser(u.id);
    console.log(`  ${u.email}: ${error ? 'FAILED - ' + error.message : 'removed'}`);
  }
  console.log('\nDone. Seed reference data (categories, achievements, games) is untouched.\n');
  process.exit(0);
}

const existing = await findDemoUsers();
if (existing.length > 0) {
  console.log(`\n${existing.length} demo account(s) already exist. Run with --clean first.\n`);
  process.exit(1);
}

console.log('\nSeeding demo content...\n');

// --- accounts -------------------------------------------------------
const ids = [];
for (const p of PEOPLE) {
  const { data, error } = await admin.auth.admin.createUser({
    email: `demo-${p.username}@example.com`,
    password: PASSWORD,
    email_confirm: true,
    user_metadata: { username: p.username, display_name: p.name },
  });
  if (error) {
    console.error(`  ${p.username}: ${error.message}`);
    process.exit(1);
  }
  ids.push(data.user.id);
  console.log(`  account  ${p.username}`);
}

// The trigger creates the profile; fill in the parts it cannot know.
await new Promise((r) => setTimeout(r, 800));
for (const [i, p] of PEOPLE.entries()) {
  await admin
    .from('profiles')
    .update({ display_name: p.name, bio: p.bio, onboarding_done: true, country_code: 'GB' })
    .eq('id', ids[i]);
}

const { data: cats } = await admin.from('categories').select('id, slug');
const catId = (slug) => cats?.find((c) => c.slug === slug)?.id ?? null;

// --- requests -------------------------------------------------------
const requestIds = [];
for (const [i, r] of REQUESTS.entries()) {
  // Spread creation times so "newest" ordering looks natural.
  const createdAt = new Date(Date.now() - (REQUESTS.length - i) * 7 * 3600_000);
  const { data, error } = await admin
    .from('purchase_requests')
    .insert({
      author_id: ids[r.by],
      title: r.title,
      reason: r.reason,
      current_alternative: r.alt,
      price: r.price,
      currency: 'GBP',
      category_id: catId(r.cat),
      urgency: r.urgency,
      blind_voting: r.blind,
      visibility: 'public',
      created_at: createdAt.toISOString(),
      closes_at: new Date(createdAt.getTime() + 72 * 3600_000).toISOString(),
    })
    .select('id')
    .single();

  if (error) {
    console.error(`  request "${r.title}": ${error.message}`);
    process.exit(1);
  }
  requestIds.push(data.id);
  console.log(`  request  ${r.title.slice(0, 48)}`);
}

// --- votes, cast properly through the RPC ---------------------------
let votes = 0;
for (const [i, rid] of requestIds.entries()) {
  for (const [j, voterId] of ids.entries()) {
    if (ids[REQUESTS[i].by] === voterId) continue; // no self-voting
    const client = createClient(URL, ANON, { auth: { persistSession: false } });
    const { error: signInError } = await client.auth.signInWithPassword({
      email: `demo-${PEOPLE[j].username}@example.com`,
      password: PASSWORD,
    });
    if (signInError) continue;

    // A deterministic but varied spread, so the bars are not all 50/50.
    const choice = (i * 7 + j * 3) % 5 < 3 ? 'buy' : 'wait';
    const { error } = await client.rpc('cast_vote', {
      p_request_id: rid,
      p_choice: choice,
      p_reason:
        choice === 'buy'
          ? 'You have thought about this for long enough.'
          : 'Give it two weeks and see if you still want it.',
    });
    if (!error) votes += 1;
  }
}
console.log(`  votes    ${votes} cast through cast_vote()`);

// --- comments -------------------------------------------------------
let comments = 0;
for (const [i, rid] of requestIds.slice(0, 5).entries()) {
  const j = (i + 1) % PEOPLE.length;
  const { error } = await admin.from('comments').insert({
    request_id: rid,
    author_id: ids[j],
    body:
      i % 2 === 0
        ? 'Check the refurbished listings before you commit — usually a third cheaper and the same warranty.'
        : 'I bought almost exactly this last year and still use it weekly. No regrets.',
  });
  if (!error) comments += 1;
}
console.log(`  comments ${comments}`);

// --- one decided request, so history and insights have something ----
await admin
  .from('purchase_requests')
  .update({
    decision: 'not_purchased',
    decided_at: new Date().toISOString(),
    decision_note: 'Slept on it and the urge passed. Repaired the old one for 40 instead.',
    status: 'decided',
  })
  .eq('id', requestIds[0]);
console.log('  decision recorded on the first request');

console.log(`\nDone.\n`);
console.log(`  Sign in as:  demo-thriftyowl@example.com`);
console.log(`  Password:    ${PASSWORD}\n`);
console.log('  Remove it all with:  npm run seed:demo -- --clean\n');
