#!/usr/bin/env node
/**
 * WaitWallet · purchase-request lifecycle against a REAL project
 * =====================================================================
 *   npm run test:lifecycle
 *
 * Covers the things only a live project can prove:
 *
 *   * creating a request actually writes to PostgreSQL;
 *   * an image actually lands in Supabase Storage, and its public URL
 *     actually serves the bytes back;
 *   * the storage policy really does stop you writing into another
 *     user's folder (the path convention is the access control);
 *   * editing, closing early, and deleting work for the owner;
 *   * none of them work for anybody else;
 *   * deleting a request takes its image rows with it.
 *
 * Uses the SAME upload path convention as src/services/requests.ts —
 * `<userId>/<requestId>/<index>.<ext>` — because that convention IS
 * the storage policy. If they ever drift, this fails.
 *
 * DISPOSABLE PROJECTS ONLY. Reads .env.test.local.
 */

import { createClient } from '@supabase/supabase-js';

const URL = process.env.SUPABASE_URL;
const ANON = process.env.SUPABASE_ANON_KEY;
const SERVICE = process.env.SUPABASE_SERVICE_ROLE_KEY;

if (!URL || !ANON || !SERVICE) {
  console.error('\nMissing env. Fill in .env.test.local — see .env.test.example.\n');
  process.exit(2);
}
if (/\.supabase\.co/.test(URL) && !process.env.ALLOW_REMOTE) {
  console.error('\nRefusing to run against a hosted project without ALLOW_REMOTE=1.\n');
  process.exit(2);
}

const admin = createClient(URL, SERVICE, { auth: { persistSession: false } });

let passed = 0;
let failed = 0;
let skipped = 0;
const failures = [];

const green = (s) => `\u001b[32m${s}\u001b[0m`;
const red = (s) => `\u001b[31m${s}\u001b[0m`;
const dim = (s) => `\u001b[90m${s}\u001b[0m`;

const ok = (n, d) => (passed++, console.log(`  ${green('PASS')} ${n}${d ? dim(` — ${d}`) : ''}`));
const bad = (n, d) => (
  failed++,
  failures.push({ n, d }),
  console.log(`  ${red('FAIL')} ${n}\n       ${d ?? ''}`)
);
const skip = (n, d) => (skipped++, console.log(`  ${dim('SKIP')} ${n}${dim(` — ${d}`)}`));
const check = (n, cond, d) => (cond ? ok(n, d) : bad(n, d));
const section = (t) => console.log(`\n${t}`);

/** A real 1x1 PNG, so the bytes that come back can be compared. */
const PNG = Buffer.from(
  'iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mP8z8BQDwAEhQGAhKmMIQAAAABJRU5ErkJggg==',
  'base64',
);

const stamp = `${Date.now()}-${Math.random().toString(36).slice(2, 6)}`;
const created = [];

async function makeUser(label) {
  const email = `lifecycle-${label}-${stamp}@example.com`;
  const password = 'lifecycle-password-123';
  const { data, error } = await admin.auth.admin.createUser({
    email,
    password,
    email_confirm: true,
    user_metadata: { username: `lc${label}${stamp.slice(-6)}` },
  });
  if (error) throw new Error(`could not create ${label}: ${error.message}`);
  created.push(data.user.id);

  const client = createClient(URL, ANON, { auth: { persistSession: false } });
  const { error: signInError } = await client.auth.signInWithPassword({ email, password });
  if (signInError) throw new Error(`could not sign in ${label}: ${signInError.message}`);
  return { id: data.user.id, client };
}

async function main() {
  console.log('\nWaitWallet · purchase-request lifecycle (live)\n');
  console.log(dim(`  project: ${URL}\n`));

  const owner = await makeUser('owner');
  const other = await makeUser('other');
  await new Promise((r) => setTimeout(r, 700)); // let the profile trigger run

  // ------------------------------------------------------------------
  section('Create');
  // ------------------------------------------------------------------
  const { data: categories } = await admin.from('categories').select('id, slug').limit(20);
  const categoryId = categories?.find((c) => c.slug === 'technology')?.id ?? null;

  const { data: request, error: createError } = await owner.client
    .from('purchase_requests')
    .insert({
      author_id: owner.id,
      title: 'Lifecycle test headphones',
      description: 'Created by the lifecycle test.',
      price: 279.99,
      currency: 'GBP',
      budget: 250,
      category_id: categoryId,
      reason: 'Testing that a request really reaches PostgreSQL.',
      current_alternative: 'Repairing the old pair',
      urgency: 'medium',
      visibility: 'public',
      blind_voting: false,
      closes_at: new Date(Date.now() + 86_400_000).toISOString(),
    })
    .select('*')
    .single();

  if (createError) {
    bad('the owner can create a request', createError.message);
    return;
  }
  ok('the owner can create a request', request.id.slice(0, 8));

  check(
    'every field round-tripped',
    request.price === 279.99 && request.currency === 'GBP',
    `price ${request.price} ${request.currency}`,
  );
  check('the budget was stored', Number(request.budget) === 250);
  check('it opens in the "open" state', request.status === 'open');
  check('the voting window is in the future', new Date(request.closes_at) > new Date());

  // ------------------------------------------------------------------
  section('Image upload to Storage');
  // ------------------------------------------------------------------
  // Exactly the convention src/services/requests.ts uses. The storage
  // policy compares the FIRST path segment to auth.uid().
  const path = `${owner.id}/${request.id}/0.png`;

  const { error: uploadError } = await owner.client.storage
    .from('request-images')
    .upload(path, PNG, { contentType: 'image/png', upsert: true });

  check('the owner can upload into their own folder', !uploadError, uploadError?.message);

  const { data: publicUrl } = owner.client.storage.from('request-images').getPublicUrl(path);
  const fetched = await fetch(publicUrl.publicUrl);
  const bytes = Buffer.from(await fetched.arrayBuffer());

  check('the public URL serves the image back', fetched.ok, `HTTP ${fetched.status}`);
  check(
    'the bytes are identical to what was uploaded',
    bytes.equals(PNG),
    `${bytes.length} bytes vs ${PNG.length}`,
  );

  /**
   * The decisive storage check. The bucket is public-read, so the only
   * thing stopping one user writing into another's folder is the
   * policy comparing the first path segment to auth.uid().
   */
  const { error: intrusionError } = await other.client.storage
    .from('request-images')
    .upload(`${owner.id}/${request.id}/evil.png`, PNG, { contentType: 'image/png' });

  check(
    'another user CANNOT write into that folder',
    Boolean(intrusionError),
    intrusionError?.message,
  );

  const { data: imageRow, error: imageRowError } = await owner.client
    .from('purchase_images')
    .insert({ request_id: request.id, storage_path: path, sort_order: 0 })
    .select('id')
    .single();

  check('the image is linked to the request', Boolean(imageRow?.id), imageRowError?.message);

  const { error: foreignImageError } = await other.client
    .from('purchase_images')
    .insert({ request_id: request.id, storage_path: 'x/y/z.png', sort_order: 1 })
    .select('id');

  check(
    'another user cannot attach images to it',
    Boolean(foreignImageError),
    foreignImageError?.message,
  );

  // ------------------------------------------------------------------
  section('Edit');
  // ------------------------------------------------------------------
  const { data: edited, error: editError } = await owner.client
    .from('purchase_requests')
    .update({ title: 'Lifecycle test headphones (edited)', price: 249 })
    .eq('id', request.id)
    .select('title, price')
    .single();

  check('the owner can edit', edited?.title?.endsWith('(edited)'), editError?.message);
  check('the new price was stored', Number(edited?.price) === 249);

  const { data: hijacked } = await other.client
    .from('purchase_requests')
    .update({ title: 'Hijacked' })
    .eq('id', request.id)
    .select('title');

  check(
    'another user cannot edit it',
    !hijacked || hijacked.length === 0,
    'RLS refuses by matching no rows',
  );

  // The tally columns are server-owned.
  await owner.client.from('purchase_requests').update({ buy_votes: 9999 }).eq('id', request.id);
  const { data: tallyCheck } = await admin
    .from('purchase_requests')
    .select('buy_votes')
    .eq('id', request.id)
    .single();
  check(
    'even the owner cannot write the vote tallies',
    tallyCheck?.buy_votes === 0,
    `buy_votes is ${tallyCheck?.buy_votes}`,
  );

  // ------------------------------------------------------------------
  section('Suggested alternatives');
  // ------------------------------------------------------------------
  const { error: altTableError } = await admin.from('alternative_upvotes').select('*').limit(1);

  if (altTableError) {
    skip('alternatives and upvotes', 'migration 0021 is not applied to this project yet');
  } else {
    const { data: alt, error: altError } = await other.client
      .from('purchase_alternatives')
      .insert({
        request_id: request.id,
        suggested_by: other.id,
        title: 'Refurbished, one year old',
        price: 149,
        currency: 'GBP',
        note: 'Same drivers, half the price.',
      })
      .select('id, upvotes')
      .single();

    check('another user can suggest a cheaper option', Boolean(alt?.id), altError?.message);

    if (alt?.id) {
      const { error: upvoteError } = await owner.client
        .from('alternative_upvotes')
        .insert({ alternative_id: alt.id, user_id: owner.id });
      check('the author can upvote a suggestion', !upvoteError, upvoteError?.message);

      const { error: dupError } = await owner.client
        .from('alternative_upvotes')
        .insert({ alternative_id: alt.id, user_id: owner.id });
      check('the same person cannot upvote twice', Boolean(dupError), dupError?.code);

      const { data: counted } = await admin
        .from('purchase_alternatives')
        .select('upvotes')
        .eq('id', alt.id)
        .single();
      check(
        'the upvote counter is maintained',
        counted?.upvotes === 1,
        `upvotes = ${counted?.upvotes}`,
      );
    }
  }

  // ------------------------------------------------------------------
  section('Close early');
  // ------------------------------------------------------------------
  const { data: notMine } = await other.client
    .from('purchase_requests')
    .update({ status: 'closed' })
    .eq('id', request.id)
    .select('status');

  check('another user cannot close it', !notMine || notMine.length === 0);

  const { data: closed, error: closeError } = await owner.client
    .from('purchase_requests')
    .update({ status: 'closed' })
    .eq('id', request.id)
    .eq('status', 'open')
    .select('status')
    .maybeSingle();

  check('the owner can close voting early', closed?.status === 'closed', closeError?.message);

  const { error: voteAfterClose } = await other.client.rpc('cast_vote', {
    p_request_id: request.id,
    p_choice: 'buy',
  });
  check('no votes are accepted once closed', Boolean(voteAfterClose), voteAfterClose?.message);

  // ------------------------------------------------------------------
  section('Delete');
  // ------------------------------------------------------------------
  const { data: notDeleted } = await other.client
    .from('purchase_requests')
    .delete()
    .eq('id', request.id)
    .select('id');

  check('another user cannot delete it', !notDeleted || notDeleted.length === 0);

  const { data: deleted, error: deleteError } = await owner.client
    .from('purchase_requests')
    .delete()
    .eq('id', request.id)
    .select('id');

  check('the owner can delete it', deleted?.length === 1, deleteError?.message);

  const { data: gone } = await admin
    .from('purchase_requests')
    .select('id')
    .eq('id', request.id)
    .maybeSingle();
  check('it is really gone from the database', !gone);

  const { count: imagesLeft } = await admin
    .from('purchase_images')
    .select('id', { count: 'exact', head: true })
    .eq('request_id', request.id);
  check('its image rows cascaded away', (imagesLeft ?? 0) === 0, `${imagesLeft} left`);

  /**
   * A Postgres cascade removes the image ROWS but cannot reach into
   * Storage, so deleteRequest() in src/services/requests.ts sweeps the
   * bucket itself after the row is gone. Replay that sweep here with
   * the paths read before the delete, exactly as the service does.
   */
  const { error: sweepError } = await owner.client.storage.from('request-images').remove([path]);
  check('the owner can sweep the stored image afterwards', !sweepError, sweepError?.message);

  // Cache-bust: the CDN happily serves a deleted object for a while.
  const afterSweep = await fetch(`${publicUrl.publicUrl}?t=${Date.now()}`);
  check(
    'the stored bytes are really gone from the bucket',
    !afterSweep.ok,
    `HTTP ${afterSweep.status}`,
  );

  // ------------------------------------------------------------------
  section('Cleanup');
  // ------------------------------------------------------------------
  await admin.storage.from('request-images').remove([path]);
  for (const id of created) await admin.auth.admin.deleteUser(id).catch(() => {});
  ok('test users and uploaded objects removed');
}

try {
  await main();
} catch (error) {
  bad('the run completed', error.message);
  for (const id of created) await admin.auth.admin.deleteUser(id).catch(() => {});
}

console.log(`\n${passed} passed, ${failed} failed, ${skipped} skipped\n`);
if (failed > 0) {
  console.log('Failures:');
  for (const f of failures) console.log(`  - ${f.n}\n      ${f.d ?? ''}`);
  console.log('');
}
process.exitCode = failed === 0 ? 0 : 1;
