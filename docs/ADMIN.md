# Admin dashboard

A separate React + Vite application in `admin/`, for moderation and operations.

---

## Running it

```bash
cd admin
npm install
cp .env.example .env     # VITE_SUPABASE_URL, VITE_SUPABASE_ANON_KEY
npm run dev              # http://localhost:5173
```

Or from the project root: `npm run admin:dev`.

```bash
npm run build            # static files in admin/dist
```

The output is static — host it anywhere (Netlify, Vercel, Cloudflare Pages, S3,
nginx). There is no server component.

---

## How access actually works

The dashboard signs in **real user accounts** and relies on the same Row Level
Security as the mobile app. It uses the **anon key**, never the service-role
key.

Three consequences worth understanding:

1. **Anyone can reach the login page and sign in.** A normal user who does will
   see "No admin access" — because they hold no role, not because the page
   decided to hide.
2. **Route guards are cosmetic.** Someone who edits the bundle to render the
   admin-users page gets an empty table and a permission error. The protection
   is in Postgres.
3. **RLS applies to admins too.** A moderator who is not a member of a private
   group cannot read its posts. That is deliberate: the privacy promise made to
   users should not have a silent exception for staff.

---

## Roles

| Role            | Can do                                                                                                     |
| --------------- | ---------------------------------------------------------------------------------------------------------- |
| **analyst**     | Read dashboards, analytics, users, requests, comments, groups                                              |
| **moderator**   | All of the above, plus reports, hiding content, suspending users, categories, game products, the audit log |
| **super_admin** | All of the above, plus granting and revoking roles, and app settings                                       |

Roles live in `public.user_roles`, which has a SELECT policy and **no write
policy at all**. Changes go only through `grant_role()` / `revoke_role()`, which
verify the caller is a super admin inside the database and write an audit entry.

### Creating the first super admin

There is no bootstrap endpoint — an endpoint that can create the first admin can
usually be made to create the second. Do it in SQL:

```sql
insert into public.user_roles (user_id, role)
select id, 'super_admin'
from auth.users
where email = 'you@example.com';
```

After that, use the **Admin users** page. `revoke_role()` refuses to remove the
last remaining super admin, so you cannot lock yourself out.

---

## The pages

**Dashboard** — live counts, newest requests, pending reports.

**Analytics** — skip rate, buy/wait split, requests by category and month,
sign-ups per month, average game score. Computed from the most recent 2000 rows
with ordinary queries: exact for that window, free to run, and labelled as such.

**Users** — search and filter profiles; suspend or unsuspend. Email addresses
live in `auth.users` and are deliberately not exposed here.

**Purchase requests / Comments** — browse, search, hide or restore. Hiding
removes content from every feed while keeping it visible to its author and to
moderators.

**Groups** — names, owners, member counts. Private group _contents_ stay private
(see above).

**Reports** — the moderation queue. Resolving a report calls
`moderate_content()`, which applies the action, records who did it, and closes
the report in one transaction.

**Categories** — the taxonomy users pick from. Deactivate rather than delete:
deleting would orphan every request that used it.

**Game products** — the answer key for the price game. These are **editorial
reference values**, not live prices. Scores are computed server-side from them.

**Notifications** — delivery stats, and a form to send a test notification **to
yourself**. See the limitation below.

**App settings** — remote configuration read by the mobile app. Anything marked
public ships to every client, so never store a secret here.

**Audit log** — append-only record of role grants, moderation actions and
account deletions. There is no UPDATE or DELETE policy for any role, including
super admins.

---

## Why you cannot broadcast a notification from here

`public.notifications` has **no INSERT policy**. Rows are written only by the
database triggers that react to real events. That is what stops a compromised
client writing to every inbox in the system.

`notify_user()` can write to any user, so it is never granted to clients. The
dashboard's test form calls `send_test_notification()`, which writes to
`auth.uid()` and nowhere else.

A genuine announcement needs a server-side job holding the service-role key —
a Supabase Edge Function or a scheduled SQL script. For example:

```sql
-- Run as the service role, not from a browser.
insert into public.notifications (user_id, type, title, body, payload)
select p.id,
       'system',
       'Scheduled maintenance',
       'WaitWallet will be briefly unavailable on Sunday at 02:00 UTC.',
       '{"screen":"notifications"}'::jsonb
from public.profiles p
join public.notification_preferences np on np.user_id = p.id
where np.on_achievement is not null;   -- adjust to your audience
```

Respect `notification_preferences` when you do.

---

## Operations

**Close expired voting windows.** `close_expired_requests()` is idempotent and
notifies each author. Schedule it hourly with `pg_cron`:

```sql
select cron.schedule(
  'close-expired-requests',
  '0 * * * *',
  $$ select public.close_expired_requests(); $$
);
```

Without a scheduler, requests past `closes_at` still refuse new votes — the RPC
checks the timestamp — they just keep `status = 'open'` until something sweeps
them.

**Keep the project awake.** A Supabase free-tier project pauses after 7 days of
inactivity and returns connection errors until resumed from the dashboard.

**Back up before schema changes.** The free tier's backup retention is limited.
`supabase db dump` before anything structural.

---

## Deploying it

Build and upload `admin/dist` to any static host. Two things to get right:

1. **SPA routing** — rewrite all paths to `/index.html`, or deep links 404.
2. **Environment** — set `VITE_SUPABASE_URL` and `VITE_SUPABASE_ANON_KEY` as
   build-time variables on the host. They are inlined into the bundle.

Because access is enforced by the database rather than by the host, putting the
dashboard behind an additional layer (a private network, basic auth, an identity
proxy) is defence in depth rather than a requirement — but it is still worth
doing for a production deployment.
