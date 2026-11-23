# Setup

From nothing to a running app. Takes about fifteen minutes.

---

## 1. Prerequisites

| Tool           | Version            | Notes                                  |
| -------------- | ------------------ | -------------------------------------- |
| Node.js        | **22.13 or newer** | Expo SDK 58 requires it                |
| npm            | 10+                | Ships with Node                        |
| Expo Go        | Latest             | Optional, for quick testing on a phone |
| Supabase CLI   | Latest             | Optional but recommended               |
| Android Studio | Latest             | Only for local APK builds              |

```bash
node --version    # must be >= 22.13
npm install
```

---

## 2. Create a Supabase project

Sign up at [supabase.com](https://supabase.com) and create a project. The free
tier is enough for development and a small deployment.

From **Project Settings → API**, copy:

- the **Project URL**
- the **anon / public** key

Do **not** copy the `service_role` key into this app. It bypasses Row Level
Security entirely. It belongs only in a server you control.

---

## 3. Apply the database schema

The migrations must run in filename order. `0001` creates the types everything
else depends on.

### With the Supabase CLI (recommended)

```bash
supabase link --project-ref <your-project-ref>
supabase db push
```

For a local stack instead:

```bash
supabase start
supabase db reset        # applies migrations, then seed.sql
```

### Without the CLI

Open the SQL editor in the Supabase dashboard and run each file in
`supabase/migrations/` **in order**, then `supabase/seed.sql`.

```
0001_init_extensions.sql          types, enums, shared triggers
0002_profiles.sql                 profiles, roles, preferences, categories
0003_purchase_requests.sql        requests, images, alternatives
0004_social.sql                   votes, comments, likes, saves, follows, blocks
0005_groups.sql                   groups, membership, invitations
0006_notifications.sql            notifications, preferences, devices
0007_games_achievements.sql       price game, achievements
0008_moderation_admin.sql         reports, moderation, settings, audit log
0009_security_functions.sql       the helper functions RLS policies call
0010_rls_policies.sql             Row Level Security on every table
0011_rpc_functions.sql            voting, groups, scoring, roles, deletion
0012_counters_and_notifications.sql   counters and notification fan-out
0013_storage.sql                  buckets and object policies
0014_achievements_engine.sql      server-side achievement awarding
0015_admin_helpers.sql            admin test-notification helper
```

### Verify it worked

```sql
select count(*) from public.categories;   -- 12 after the seed
select count(*) from public.price_games;  -- 12 after the seed

-- Every table should report rowsecurity = true
select tablename, rowsecurity
from pg_tables
where schemaname = 'public'
order by tablename;
```

---

## 4. Configure the app

```bash
cp .env.example .env
```

```bash
EXPO_PUBLIC_SUPABASE_URL=https://your-project-ref.supabase.co
EXPO_PUBLIC_SUPABASE_ANON_KEY=eyJhbGci...
```

**Why the anon key is safe to ship.** It carries no privileges of its own.
Every table it can reach is protected by Row Level Security, so the key only
ever grants what the policies allow for the signed-in user. That is the design,
not a compromise.

Environment variables are inlined at bundle time, so restart after editing:

```bash
npx expo start --clear
```

If the values are missing or malformed, the app shows a setup screen naming the
problem instead of failing on the first query.

---

## 5. Email confirmation

By default Supabase requires users to confirm their email address. Either:

- **Keep it on** — users land on the "check your inbox" screen after signing up.
  Good for production.
- **Turn it off for development** — Authentication → Providers → Email →
  disable "Confirm email". Sign-up then logs straight in.

For local development with `supabase start`, confirmation emails are captured by
Inbucket at <http://127.0.0.1:54324>.

---

## 6. Run it

```bash
npx expo start
```

Press `a` for Android, `i` for iOS (macOS only), or scan the QR code with Expo
Go.

### What works in Expo Go, and what does not

| Feature                       | Expo Go                 | Development build |
| ----------------------------- | ----------------------- | ----------------- |
| Everything except push        | ✅                      | ✅                |
| Local notifications           | ✅                      | ✅                |
| **Remote push notifications** | ❌ on Android (SDK 53+) | ✅                |

Push is optional. The in-app notification inbox is the primary channel and is
written by database triggers, so nothing is lost without it.

---

## 7. Demo data (optional)

`seed.sql` cannot create users — passwords must be hashed by Supabase Auth. So:

1. Sign up two accounts in the app.
2. Run in the SQL editor:

```sql
select public.seed_demo_content();
```

It is a no-op unless at least two users exist, and it never duplicates data.

---

## 8. Make yourself an admin

Role assignment is deliberately not self-service. Grant the first super admin
directly in SQL:

```sql
insert into public.user_roles (user_id, role)
select id, 'super_admin' from auth.users where email = 'you@example.com';
```

After that, use the admin dashboard to grant further roles — it goes through
`grant_role()`, which requires an existing super admin and writes an audit
entry. See [ADMIN.md](ADMIN.md).

---

## 9. Verify the security rules

The Jest suite mocks Supabase, which proves nothing about the policies. There
are two harnesses that do.

### The one you should run: no setup at all

```bash
npm run test:rls
```

This boots an in-process Postgres 18 (PGlite — Postgres compiled to WASM),
applies the real migrations and `seed.sql`, then attacks the database as three
users. 93 assertions: no self-voting, no double voting, private groups stay
private, no self-promotion to admin, game scores computed server-side, and the
positive cases too.

No Docker, no Supabase account, no network. It is part of `npm run verify`, so
it runs on every check, and it is what caught the four real policy bugs fixed
in migrations `0016`–`0019`.

It shims the `auth` and `storage` schemas, so it covers the **database rules**
rather than token handling.

### The fuller one: against a real Supabase project

```bash
supabase start     # needs Docker

SUPABASE_URL=http://127.0.0.1:54321 \
SUPABASE_ANON_KEY=<anon key> \
SUPABASE_SERVICE_ROLE_KEY=<service role key> \
npm run test:rls:remote
```

Same class of assertions, but through real GoTrue sign-ups and real JWTs, so it
also exercises authentication. It creates three throwaway users and deletes
them afterwards, and refuses to run against a hosted project unless you set
`ALLOW_REMOTE=1`.

### Authentication end to end

```bash
cp .env.test.example .env.test.local    # then fill it in
npm run test:auth
```

`.env.test.local` is gitignored, and the script loads it itself via Node's
`--env-file-if-exists`. Putting the keys in a file rather than on the command
line keeps the service-role key out of your shell history and out of the
process list.

Drives the whole flow against real GoTrue, with nothing mocked: sign-up and
automatic profile creation, duplicate-email rejection, wrong-password
rejection, sign-in, **session restore from a refresh token** (what the app does
on cold start), sign-out, password reset without leaking whether an address is
registered, changing a password and confirming the old one stops working, and
account deletion including the cascade to the user's requests.

The service-role key is used only to confirm test addresses and clean up. The
app never sees it.

### Voting edge cases

```bash
npm run test:voting
```

No Docker, no project, no credentials — it builds a Postgres in-process and
runs the real migrations against it, then votes as six users. Covers the
author voting on their own request, signed-out voting, duplicates, changing a
vote, direct writes to `votes`, retraction, tally drift and self-healing,
closed and expired requests, voting on a private group or a blocker's request,
over-long reasons, and blind voting from both sides of the curtain.

### The purchase-request lifecycle

```bash
ALLOW_REMOTE=1 npm run test:lifecycle
```

Reads the same `.env.test.local`. This is the only suite that touches
Supabase **Storage**, so it is the one that proves image upload actually
works rather than merely compiling:

- creates a request and checks every field round-tripped;
- uploads a real PNG, fetches the public URL and compares the bytes;
- confirms a second user **cannot** write into the author's folder — the
  `<userId>/<requestId>/<n>.<ext>` path convention _is_ the access control,
  so the test uses the same convention the app does and fails if they drift;
- edits, closes voting early, and deletes;
- confirms the image rows cascaded and the stored bytes were swept;
- confirms a second user cannot edit, close, attach images to, or delete it.

It creates two throwaway users, removes them afterwards, and refuses to run
against a hosted project without `ALLOW_REMOTE=1`. If `0021` has not been
applied, the alternatives section reports `SKIP` rather than passing.

---

## Free-tier limits

Everything here runs on free tiers. The ceilings you will actually meet:

### Supabase free tier

| Resource             | Limit                             | What it means here                              |
| -------------------- | --------------------------------- | ----------------------------------------------- |
| Database             | 500 MB                            | Tens of thousands of requests and votes         |
| Storage              | 1 GB                              | Roughly 400–1000 product photos at the 5 MB cap |
| Bandwidth            | 5 GB/month                        | Image delivery dominates this                   |
| Monthly active users | 50,000                            | Generous for auth                               |
| Edge Functions       | 500k invocations                  | Unused by default                               |
| **Project pausing**  | After **7 days** with no activity | The main gotcha                                 |

A paused project returns connection errors until you resume it from the
dashboard. For anything real, keep it active or upgrade.

### Expo / EAS free tier

- **EAS Build**: limited free builds per month, on a shared queue (waits can be
  long). Building locally avoids this entirely — see [BUILD.md](BUILD.md).
- **EAS Update**: free for modest usage.
- **Push notifications**: free and unlimited through Expo's service.

### Where you would feel the limits first

1. **Storage bandwidth** — images are served on every feed scroll. Add a CDN or
   resize on upload before this bites.
2. **Project pausing** — the one that surprises people.
3. **Database size** — only after substantial real usage.

---

## Troubleshooting

**"WaitWallet needs setting up"**
`.env` is missing or malformed. Check the URL starts with `https://` and restart
with `--clear`.

**Queries return nothing, but there is data**
Expected if you are not signed in, or RLS is correctly hiding it. Check in the
SQL editor, which bypasses RLS.

**`relation "public.profiles" does not exist`**
Migrations have not been applied, or not in order.

**Sign-up succeeds but no profile appears**
The `on_auth_user_created` trigger did not run. Confirm `0002_profiles.sql` was
applied in full.

**Images fail to upload**
Check the buckets exist (`0013_storage.sql`) and that the path begins with the
user's id — the storage policy requires it.

**Changes to `.env` are ignored**
They are inlined at bundle time. `npx expo start --clear`.
