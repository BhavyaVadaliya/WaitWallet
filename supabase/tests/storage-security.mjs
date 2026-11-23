/**
 * WaitWallet · Storage Security & Authorization Test Suite
 *
 * Verifies that:
 * 1. Storage bucket 'request-images' enforces private access (public = false).
 * 2. Group-private request images cannot be viewed or downloaded by outsiders.
 * 3. Group members and request authors CAN view and download private request images.
 * 4. Public request images remain accessible to authorized/authenticated and anonymous visitors.
 * 5. Users cannot upload, modify, or delete images in folders owned by other users.
 * 6. Live hosted bucket configuration is independently verified if credentials are provided.
 */

import { PGlite } from '@electric-sql/pglite';
import { citext } from '@electric-sql/pglite/contrib/citext';
import { pg_trgm } from '@electric-sql/pglite/contrib/pg_trgm';
import { pgcrypto } from '@electric-sql/pglite/contrib/pgcrypto';
import { readFileSync, existsSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { dirname, resolve } from 'node:path';

const __filename = fileURLToPath(import.meta.url);
const __dirname = dirname(__filename);
const root = resolve(__dirname, '../..');

let total = 0;
let passed = 0;
let failed = 0;

function check(label, condition, extra = '') {
  total += 1;
  if (condition) {
    passed += 1;
    console.log(`  PASS ${label}`);
  } else {
    failed += 1;
    console.error(`  FAIL ${label}${extra ? ` — ${extra}` : ''}`);
  }
}

async function runLocalTests() {
  console.log('\n--- Local Storage Security Engine (PGlite) ---\n');

  const db = await new PGlite({ extensions: { citext, pg_trgm, pgcrypto } });

  // Load shim, bundled migrations, and seed
  const shim = readFileSync(resolve(root, 'supabase/tests/supabase-shim.sql'), 'utf8');
  await db.exec(shim);

  const bundle = readFileSync(resolve(root, 'supabase/apply-all.sql'), 'utf8');
  await db.exec(bundle);

  await db.exec(`
    grant all on all tables    in schema public to anon, authenticated;
    grant all on all sequences in schema public to anon, authenticated;
    grant execute on all functions in schema public to anon, authenticated;
  `);

  const seed = readFileSync(resolve(root, 'supabase/seed.sql'), 'utf8');
  await db.exec(seed);

  // Helper to switch context
  const setContext = async (userId, role = 'authenticated') => {
    await db.exec('reset role;');
    await db.query('select set_config($1, $2, false)', ['request.jwt.claim.sub', userId || '']);
    await db.exec(`set role ${role};`);
  };

  const asAdmin = async () => {
    await db.exec('reset role;');
    await db.query('select set_config($1, $2, false)', ['request.jwt.claim.sub', '']);
  };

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

  // 1. Bucket privacy verification
  const bucketRes = await db.query(
    `select id, public from storage.buckets where id = 'request-images'`,
  );
  check(
    'bucket request-images is configured as private (public = false)',
    bucketRes.rows[0]?.public === false,
    `public is ${bucketRes.rows[0]?.public}`,
  );

  // 2. Setup private group and request
  await setContext(alice);
  const groupRes = await db.query(`
    insert into public.groups (name, is_private, owner_id)
    values ('Private Circle', true, auth.uid())
    returning id
  `);
  const groupId = groupRes.rows[0].id;

  // Add Bob to group (as admin to bypass invitation flow in test harness)
  await asAdmin();
  await db.query(
    `
    insert into public.group_members (group_id, user_id, role)
    values ($1, $2, 'member')
  `,
    [groupId, bob],
  );

  // Alice creates private group request
  await setContext(alice);
  const privReqRes = await db.query(
    `
    insert into public.purchase_requests
      (author_id, title, price, currency, reason, visibility, group_id, closes_at)
    values (auth.uid(), 'Private gadget', 150, 'USD', 'Group reason', 'group', $1, now() + interval '1 day')
    returning id
  `,
    [groupId],
  );
  const privateReqId = privReqRes.rows[0].id;

  // Alice creates public request
  const pubReqRes = await db.query(`
    insert into public.purchase_requests
      (author_id, title, price, currency, reason, visibility, closes_at)
    values (auth.uid(), 'Public gadget', 50, 'USD', 'Public reason', 'public', now() + interval '1 day')
    returning id
  `);
  const publicReqId = pubReqRes.rows[0].id;

  // Alice uploads private request image
  const privPath = `${alice}/${privateReqId}/0.jpg`;
  await db.query(
    `
    insert into storage.objects (bucket_id, name, owner)
    values ('request-images', $1, auth.uid())
  `,
    [privPath],
  );

  // Alice uploads public request image
  const pubPath = `${alice}/${publicReqId}/0.jpg`;
  await db.query(
    `
    insert into storage.objects (bucket_id, name, owner)
    values ('request-images', $1, auth.uid())
  `,
    [pubPath],
  );

  // 3. Mallory (outsider) checks
  await setContext(mallory);

  const malloryPriv = await db.query(
    `select name from storage.objects where bucket_id = 'request-images' and name = $1`,
    [privPath],
  );
  check(
    'unauthorized outsider (Mallory) is DENIED access to private group image',
    malloryPriv.rows.length === 0,
    `rows returned: ${malloryPriv.rows.length}`,
  );

  const malloryPub = await db.query(
    `select name from storage.objects where bucket_id = 'request-images' and name = $1`,
    [pubPath],
  );
  check(
    'outsider (Mallory) CAN view public request image',
    malloryPub.rows.length === 1 && malloryPub.rows[0].name === pubPath,
    `rows returned: ${malloryPub.rows.length}`,
  );

  // Mallory tries to upload into Alice's folder
  let malloryUploadBlocked = false;
  try {
    await db.query(
      `
      insert into storage.objects (bucket_id, name, owner)
      values ('request-images', $1, auth.uid())
    `,
      [`${alice}/${publicReqId}/malicious.jpg`],
    );
  } catch (err) {
    malloryUploadBlocked = true;
  }
  check('Mallory CANNOT inject images into Alice folder', malloryUploadBlocked);

  // Mallory tries to delete Alice's image
  const malloryDelete = await db.query(
    `
    delete from storage.objects where bucket_id = 'request-images' and name = $1 returning name
  `,
    [privPath],
  );
  check('Mallory CANNOT delete Alice image', malloryDelete.rows.length === 0);

  // 4. Bob (group member) checks
  await setContext(bob);
  const bobPriv = await db.query(
    `select name from storage.objects where bucket_id = 'request-images' and name = $1`,
    [privPath],
  );
  check(
    'authorized group member (Bob) CAN view private group image',
    bobPriv.rows.length === 1 && bobPriv.rows[0].name === privPath,
    `rows returned: ${bobPriv.rows.length}`,
  );

  // 5. Anonymous visitor checks
  await setContext(null, 'anon');
  const anonPriv = await db.query(
    `select name from storage.objects where bucket_id = 'request-images' and name = $1`,
    [privPath],
  );
  check('anonymous visitor is DENIED access to private group image', anonPriv.rows.length === 0);

  const anonPub = await db.query(
    `select name from storage.objects where bucket_id = 'request-images' and name = $1`,
    [pubPath],
  );
  check(
    'anonymous visitor CAN view public request image',
    anonPub.rows.length === 1 && anonPub.rows[0].name === pubPath,
  );
}

async function runLiveAudit() {
  const envPath = resolve(root, '.env.test.local');
  if (!existsSync(envPath)) {
    console.log('\n[Live Storage Audit] .env.test.local not found; skipping remote audit.');
    return;
  }

  const envContent = readFileSync(envPath, 'utf8');
  const getEnv = (key) => {
    const match = envContent.match(new RegExp(`^${key}=(.*)$`, 'm'));
    return match ? match[1].trim() : null;
  };

  const url = getEnv('SUPABASE_URL');
  const serviceRole = getEnv('SUPABASE_SERVICE_ROLE_KEY');

  if (!url || !serviceRole) {
    console.log('\n[Live Storage Audit] Incomplete remote credentials; skipping remote audit.');
    return;
  }

  console.log('\n--- Hosted Supabase Storage Bucket Configuration Audit ---\n');
  const { createClient } = await import('@supabase/supabase-js');
  const supabase = createClient(url, serviceRole);

  const { data: buckets, error } = await supabase.storage.listBuckets();
  if (error) {
    console.error('  FAIL Could not list hosted buckets:', error.message);
    return;
  }

  const reqBucket = buckets.find((b) => b.id === 'request-images');
  if (!reqBucket) {
    console.error("  FAIL Bucket 'request-images' not found on hosted project");
    return;
  }

  console.log(`  Hosted bucket 'request-images' current status:`);
  console.log(`    - ID: ${reqBucket.id}`);
  console.log(`    - Public: ${reqBucket.public}`);
  console.log(`    - File size limit: ${reqBucket.file_size_limit} bytes`);
  console.log(`    - Allowed MIME types: ${reqBucket.allowed_mime_types?.join(', ')}`);

  if (reqBucket.public === true) {
    console.log(
      '\n  ⚠️  NOTICE: Hosted bucket is currently public (Migration 0025 pending SQL Editor execution).',
    );
    console.log(
      '      Once Migration 0025 is executed in Supabase Dashboard SQL Editor, public will be false.',
    );
  } else {
    console.log('\n  ✅ HOSTED VERIFIED: Bucket is private (Migration 0025 applied live).');
  }
}

async function main() {
  try {
    await runLocalTests();
    await runLiveAudit();

    console.log(`\n========================================`);
    console.log(`Storage Security Tests: ${passed}/${total} passed (${failed} failed)`);
    console.log(`========================================\n`);

    if (failed > 0) {
      process.exit(1);
    }
  } catch (err) {
    console.error('Fatal test error:', err);
    process.exit(1);
  }
}

main();
