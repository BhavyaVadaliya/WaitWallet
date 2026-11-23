#!/usr/bin/env node
/**
 * Update existing requests to have active voting windows, and seed fresh
 * high-interest open items with future closes_at timestamps.
 */

import { createClient } from '@supabase/supabase-js';
import fs from 'fs';

const env = fs.readFileSync('.env.test.local', 'utf8');
const URL = env.match(/SUPABASE_URL=([^\r\n]+)/)?.[1];
const SERVICE = env.match(/SUPABASE_SERVICE_ROLE_KEY=([^\r\n]+)/)?.[1];
const ANON = env.match(/SUPABASE_ANON_KEY=([^\r\n]+)/)?.[1];

if (!URL || !SERVICE) {
  console.error('Missing SUPABASE_URL or SUPABASE_SERVICE_ROLE_KEY in .env.test.local');
  process.exit(1);
}

const admin = createClient(URL, SERVICE, { auth: { persistSession: false } });

async function main() {
  console.log(
    '1. Updating existing open requests to have active voting windows (closes_at in future)...',
  );
  const future14Days = new Date(Date.now() + 14 * 24 * 3600_000).toISOString();

  const { data: updatedExisting, error: updateError } = await admin
    .from('purchase_requests')
    .update({ closes_at: future14Days })
    .eq('status', 'open')
    .select('id, title, closes_at');

  if (updateError) {
    console.error('Failed to update existing requests:', updateError);
  } else {
    console.log(
      `Updated ${updatedExisting?.length ?? 0} existing open requests to closes_at: ${future14Days}`,
    );
  }

  console.log('\n2. Fetching demo users and categories for fresh open items...');
  const { data: usersData } = await admin.auth.admin.listUsers();
  const demoUsers = (usersData?.users ?? []).filter((u) => (u.email ?? '').startsWith('demo-'));

  if (demoUsers.length === 0) {
    console.log('No demo accounts found. Exiting.');
    return;
  }

  const { data: categories } = await admin.from('categories').select('id, slug');
  const getCatId = (slug) => categories?.find((c) => c.slug === slug)?.id ?? null;

  const NEW_OPEN_ITEMS = [
    {
      title: 'Sony WH-1000XM5 Wireless Noise Cancelling Headphones',
      price: 348,
      currency: 'USD',
      cat: 'technology',
      urgency: 'high',
      blind: false,
      reason:
        'Need top-tier active noise cancellation for daily commute and open-plan office work. My old pair broke after 4 years.',
      alt: 'Anker Soundcore Space Q45 for $120',
      userIndex: 0,
    },
    {
      title: 'PlayStation 5 Slim Digital Edition',
      price: 449,
      currency: 'USD',
      cat: 'gaming',
      urgency: 'medium',
      blind: false,
      reason:
        'Debating picking this up for GTA 6 and holiday exclusives. Worried I won’t have enough free time to justify the cost.',
      alt: 'Stick with my PS4 backlog for another year',
      userIndex: 1,
    },
    {
      title: 'Apple MacBook Air 15-inch M3 (16GB RAM)',
      price: 1299,
      currency: 'USD',
      cat: 'technology',
      urgency: 'low',
      blind: true,
      reason:
        'Upgrading my 2019 Intel MacBook. Battery life is down to 2 hours. Is M3 worth it or should I wait for refurbished M4?',
      alt: 'Replacing the battery on the Intel Mac for $180',
      userIndex: 2,
    },
    {
      title: 'Nike Air Max Pulse 2026 Edition',
      price: 150,
      currency: 'USD',
      cat: 'fashion',
      urgency: 'medium',
      blind: false,
      reason:
        'Loved the styling and cushion when I tried them in store. Do they hold up for daily walking or do they wear out fast?',
      alt: 'Clean up my existing Pegasus runners',
      userIndex: 3,
    },
    {
      title: 'Anker 737 Power Bank (24,000mAh 140W)',
      price: 89.99,
      currency: 'USD',
      cat: 'technology',
      urgency: 'high',
      blind: false,
      reason:
        'Traveling overseas for two weeks and need something capable of charging my laptop on the go. Currently on 25% discount.',
      alt: 'Smaller 10,000mAh phone bank that I already own',
      userIndex: 0,
    },
    {
      title: 'Breville Barista Touch Espresso Machine',
      price: 999,
      currency: 'USD',
      cat: 'home',
      urgency: 'low',
      blind: false,
      reason:
        'We spend around $350 a month combined on specialty coffee and lattes. High initial price but pays off if we actually use it daily.',
      alt: 'Aeropress and handheld milk frother',
      userIndex: 1,
    },
  ];

  console.log('\n3. Inserting new open purchase requests...');
  for (const item of NEW_OPEN_ITEMS) {
    const author = demoUsers[item.userIndex % demoUsers.length];

    // Check if this item title already exists
    const { data: existing } = await admin
      .from('purchase_requests')
      .select('id')
      .eq('title', item.title)
      .maybeSingle();

    if (existing) {
      console.log(`Item already exists: "${item.title}". Updating closes_at.`);
      await admin
        .from('purchase_requests')
        .update({
          closes_at: future14Days,
          status: 'open',
        })
        .eq('id', existing.id);
      continue;
    }

    const { data: created, error: createError } = await admin
      .from('purchase_requests')
      .insert({
        author_id: author.id,
        title: item.title,
        price: item.price,
        currency: item.currency,
        category_id: getCatId(item.cat),
        urgency: item.urgency,
        blind_voting: item.blind,
        reason: item.reason,
        current_alternative: item.alt,
        visibility: 'public',
        status: 'open',
        closes_at: future14Days,
        created_at: new Date().toISOString(),
      })
      .select('id, title')
      .single();

    if (createError) {
      console.error(`Failed to create "${item.title}":`, createError.message);
    } else {
      console.log(`Created: "${created.title}" (ID: ${created.id})`);

      // Cast initial demo votes from other demo users
      for (let j = 0; j < demoUsers.length; j++) {
        const voter = demoUsers[j];
        if (voter.id === author.id) continue;

        const client = createClient(URL, ANON, { auth: { persistSession: false } });
        const { error: signInErr } = await client.auth.signInWithPassword({
          email: voter.email,
          password: 'demo-password-12345',
        });
        if (signInErr) continue;

        const choice = j % 2 === 0 ? 'buy' : 'wait';
        await client.rpc('cast_vote', {
          p_request_id: created.id,
          p_choice: choice,
          p_reason:
            choice === 'buy'
              ? 'Go for it! Great value for daily use.'
              : 'Wait for a better sale, not worth full retail.',
        });
      }
    }
  }

  console.log('\n4. Verifying active items count in hosted Supabase...');
  const { data: activeList } = await admin
    .from('purchase_requests')
    .select('id, title, status, closes_at, buy_votes, wait_votes')
    .eq('status', 'open')
    .gt('closes_at', new Date().toISOString());

  console.log(`Total active items now open for voting: ${activeList?.length ?? 0}`);
  for (const act of (activeList ?? []).slice(0, 10)) {
    console.log(
      `  - [OPEN] ${act.title.slice(0, 45)} (Votes: BUY ${act.buy_votes} | WAIT ${act.wait_votes}) Closes: ${act.closes_at}`,
    );
  }
}

main().catch(console.error);
