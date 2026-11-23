# Security

What WaitWallet protects, how, and why each decision was made.

---

## The principle

**The database is the authority.** Every rule that matters is enforced in
Postgres, not in the app. The mobile client and the admin dashboard are two
untrusted clients talking to the same protected API with the same public key.
If someone rebuilds the app, writes their own client, or calls PostgREST with
`curl`, they get exactly the same permissions.

Client-side checks exist only so users see a helpful message before they tap,
never as the thing that stops them.

---

## Row Level Security

RLS is enabled on **all 27 tables** in `public`. `audit_logs` additionally uses
`FORCE ROW LEVEL SECURITY` so even the table owner cannot bypass it.

### A missing policy is a locked door

Several tables have deliberately **no INSERT policy**. That is not an oversight:

| Table               | No direct write      | Why                                    |
| ------------------- | -------------------- | -------------------------------------- |
| `votes`             | INSERT/UPDATE/DELETE | All voting rules live in `cast_vote()` |
| `group_members`     | INSERT               | Joining requires a valid invite token  |
| `user_roles`        | all writes           | Stops self-promotion to admin          |
| `notifications`     | INSERT               | Stops inbox spam; triggers write these |
| `game_scores`       | INSERT               | Scores are computed server-side        |
| `user_achievements` | INSERT               | Badges are awarded server-side         |
| `audit_logs`        | INSERT/UPDATE/DELETE | Append-only via definer functions      |

The only way into those tables is a `SECURITY DEFINER` function that does its
own authorisation first.

### Why the helper functions are `SECURITY DEFINER`

A policy that needs to consult another RLS-protected table ("can I see this
request? → am I in its group?") would recurse forever if the lookup were itself
policy-checked. Wrapping each lookup in a definer function breaks the cycle.
Each one is narrow, returns only a boolean, and pins `search_path` so it cannot
be hijacked by a shadowed schema.

`can_view_request()` is the single source of truth for read access and is reused
by the requests, votes and comments policies — so visibility cannot drift
between them.

---

## Voting

Voting is the feature most worth attacking, so it has the most defence.

| Rule                                        | Enforced by                                   |
| ------------------------------------------- | --------------------------------------------- |
| You cannot vote on your own request         | `cast_vote()` raises `42501`                  |
| You cannot vote twice                       | `PRIMARY KEY (request_id, voter_id)`          |
| You cannot vote after closing               | `cast_vote()` checks `status` and `closes_at` |
| You cannot vote on something you cannot see | `cast_vote()` calls `can_view_request()`      |
| You cannot write the tallies                | `tg_requests_guard_protected` reverts them    |
| Concurrent votes cannot corrupt the count   | `SELECT … FOR UPDATE` row lock                |

Two details worth calling out:

**Tallies are recomputed, not incremented.** `cast_vote()` recounts from
`public.votes` rather than applying a delta. That makes the counts self-healing
and correct when someone _changes_ a vote, where a naive increment would
double-count.

**The tally guard uses a transaction-scoped flag.** `cast_vote()` sets
`waitwallet.tally_write` with `set_config(..., true)`, so the permission to move
tallies exists only inside that transaction and cannot leak to another statement
on the same connection.

---

## Private groups

A private group's UUID is not a secret — it appears in links and logs. So
knowing it must not be enough to get in.

- `group_members` has **no INSERT policy**. Joining happens only through
  `accept_group_invitation()`, which validates the token, its expiry, its use
  count, and (for a targeted invite) that you are the addressee.
- Invite tokens are `encode(gen_random_bytes(24), 'hex')` — 192 bits of
  randomness, never derived from the group id.
- Group-visible requests are filtered by `can_view_request()`, which checks
  membership. The admin dashboard is subject to this too: an admin who is not a
  member cannot read a private group's posts. That is intentional, because the
  privacy promise made to users should not have a silent exception.
- `groups.owner_id` is protected by `tg_groups_protect_owner`: group managers
  (admins) cannot hijack group ownership by updating `groups` directly. Ownership
  moves exclusively through `transfer_group_ownership()`.
- Group invitations are protected against tampering by `tg_group_invitations_guard_update`:
  bearer tokens, group IDs, and inviter IDs are immutable. Invitees can only
  decline pending invites and cannot inflate `max_uses` or extend `expires_at`.
- Invitations enforce symmetrical blocking against both the inviter and the group owner:
  an admin cannot invite someone blocked by the owner, and an open link cannot be
  redeemed by someone who blocked the owner.
- `accept_group_invitation()` rejects users who are already members, preserving
  invite token use counts and avoiding spurious notifications.
- **Private group storage protection (Migration 0025)**: The wide-open public read
  policy on `request-images` is replaced with `can_view_request()`. For private group
  requests, image objects in `storage.objects` can only be selected by group members
  and staff. Unauthenticated callers and non-members are refused access. Public requests
  remain globally viewable. Short-lived signed URLs (`createSignedStorageUrl`) provide
  secure authenticated access.

---

## Notifications and inboxes

In-app notifications are personal communications. The security rules ensure
nobody can read, forge, or tamper with another user's inbox.

- **Inboxes are private.** `notifications_select`, `notifications_update`, and
  `notifications_delete` all enforce `user_id = auth.uid()`. You cannot select,
  read, mark read, or delete someone else's notification.
- **No direct writes.** `notifications` has **no INSERT policy**. Users cannot
  insert into another user's inbox, nor into their own to fake a badge or alert.
- **RPC execution revoked.** Execution of `notify_user()` is revoked from `public`,
  `anon`, and `authenticated`. Clients cannot call `supabase.rpc('notify_user')`
  directly to bypass trigger logic.
- **Notification fields are immutable.** `tg_notifications_protect_fields` rejects
  any attempt to update `title`, `body`, `type`, `payload`, `actor_id`, `request_id`,
  `comment_id`, or `group_id`. Only `read_at` may be updated by the recipient.
- **The notification gate.** Every notification passes through `notify_user()`,
  which verifies:
  1. Actor is not recipient (no self-notifications).
  2. Symmetrical block check: if either user has blocked the other, nothing is sent.
  3. User notification preferences: respects per-channel switches in
     `notification_preferences`.

---

## Privilege escalation

Roles live in their own table, never on `profiles`, so "update your own profile"
can never touch them.

- `user_roles` has a SELECT policy only.
- `grant_role()` and `revoke_role()` require an existing `super_admin`, verified
  server-side from `auth.uid()`.
- `revoke_role()` refuses to remove the last remaining super admin, so you
  cannot lock everyone out.
- Every grant and revoke writes to `audit_logs`.
- `tg_profiles_guard_protected` silently reverts any attempt by a non-admin to
  change `moderation`, `is_suspended`, `reputation` or their own counters.

The first super admin must be created directly in SQL. There is no bootstrap
endpoint, because an endpoint that can create the first admin can usually be
made to create the second.

---

## Storage

Path convention: the **first segment is the owner's user id**, and the policies
compare it to `auth.uid()`:

```sql
(storage.foldername(name))[1] = auth.uid()::text
```

Buckets are capped at 2 MB (avatars) / 5 MB (request images) and restricted to
`image/jpeg`, `image/png`, `image/webp`. Group avatars use `<group_id>/…` and
check `is_group_manager()` instead.

This is why upload paths are constructed server-side-ish in
`uploadRequestImage()` and never taken from user input.

---

## Secrets

The **service-role key bypasses RLS completely**. It appears nowhere in either
application:

- Not in `.env.example` as an `EXPO_PUBLIC_` variable.
- Not in the admin dashboard, which authenticates real admin users and relies on
  the same RLS as the mobile app.
- `.gitignore` excludes `.env` and `admin/.env`.

If a future feature genuinely needs to bypass RLS — a broadcast notification
job, a bulk export — it belongs in a Supabase Edge Function with the key held as
a server-side secret. The admin dashboard's "send a test notification" is
deliberately limited to the caller's own inbox for exactly this reason.

`EXPO_PUBLIC_*` variables are **inlined into the app bundle** and readable by
anyone who downloads the APK. Only genuinely public values go there.

---

## Sessions

Refresh tokens are stored in `expo-secure-store` (iOS keychain / Android
keystore). SecureStore rejects values over roughly 2 KB and a Supabase session
can exceed that, so `storage-adapter.ts` chunks the value and stores a small
manifest under the real key. A missing chunk is treated as no session, so a
corrupt store asks the user to sign in again rather than crashing.

Supabase's refresh timer does not fire while an app is backgrounded, so
`startAuthAutoRefresh()` stops and restarts it on `AppState` changes.

On web there is no secure store and the session falls back to `localStorage`.
That is a real downgrade, and the reason the web build is for development
convenience rather than production.

---

## Abuse controls

| Vector              | Control                                                |
| ------------------- | ------------------------------------------------------ |
| Vote stuffing       | One vote per user per request, enforced by the PK      |
| Comment spam        | Length limits; reports; moderators can hide            |
| Duplicate reports   | Partial unique index per reporter and target           |
| Invite link abuse   | Use limits and expiry, checked server-side             |
| Harassment          | Symmetric blocking; blocks delete follows both ways    |
| Fake game scores    | Scores computed server-side from the seeded answer key |
| Self-awarded badges | Only `evaluate_achievements()` can insert              |
| Auth brute force    | Supabase's own rate limiting                           |

Blocking is symmetric in effect: `is_blocked_between()` checks both directions,
so a blocked user cannot see the blocker's content either.

---

## Input validation

Validation exists in both places on purpose:

- **Zod** (`src/lib/validation.ts`) — immediate, specific messages while typing.
- **CHECK constraints** — the actual guarantee, since a client can be modified.

They mirror each other deliberately: `purchase_requests_group_consistency` in
SQL and the `groupId` refinement in Zod express the same rule, and both are
covered by tests.

URLs on `purchase_alternatives` are constrained to `^https?://` so a
`javascript:` link cannot be stored.

---

## Account deletion

`delete_account()` deletes the `auth.users` row, which cascades to the profile
and everything that references it. The UI requires typing `DELETE` first, and
the action is written to `audit_logs` before the deletion.

It takes no arguments — the account is derived from `auth.uid()` — so one user
can never delete another.

---

## Verification

The policies are not just reviewed — they are executed.

```bash
npm run test:rls           # 93 assertions, no Docker needed
```

`supabase/tests/rls-local.mjs` boots an in-process Postgres 18 (PGlite),
applies the **real, unmodified migrations**, then attacks the result as three
users: an author, a bystander, and an attacker. It asserts both directions —
that legitimate actions succeed and that illegitimate ones are refused — which
matters, because a policy that denies everything would otherwise look perfect.

One design note that makes the results trustworthy: the harness explicitly
grants `anon` and `authenticated` the same table privileges Supabase does. Had
it skipped them, every write would fail with _permission denied_ and the
denial assertions would pass without RLS being consulted at all — green for
entirely the wrong reason.

### Defects this found

Running the SQL surfaced seven real bugs that type checking, linting, 226 unit
tests and a successful app bundle had all passed over. Four would have been
visible on day one; two were security holes; one quietly told users a deletion
had worked when it had not.

| #   | Defect                                                                                                               | Consequence                                                                                                          | Fixed in |
| --- | -------------------------------------------------------------------------------------------------------------------- | -------------------------------------------------------------------------------------------------------------------- | -------- |
| 1   | `purchase_requests_select` called a STABLE function that re-read the table                                           | `INSERT … RETURNING` was refused, so **posting a request failed entirely** — and `supabase-js` always uses RETURNING | `0016`   |
| 2   | `cast_vote`'s `RETURNS TABLE` names collided with `votes` columns in `ON CONFLICT`                                   | `column reference "request_id" is ambiguous` — **every vote failed**                                                 | `0017`   |
| 3   | `is_group_manager()` returned `NULL`, not `false`, for a non-member                                                  | `IF NOT can_invite_to_group(...)` never fired: **a stranger could mint and redeem an invite to a private group**     | `0018`   |
| 4   | Untyped `CASE` assigned to enum columns                                                                              | **Nobody could redeem an invitation**; closing a report would have failed too                                        | `0018`   |
| 5   | Owner-protection ran in a BEFORE DELETE trigger, which cannot tell a user's "Leave group" from a foreign-key cascade | **A group owner could not delete their account** - `delete_account()` aborted                                        | `0020`   |
| 6   | `deleteRequest()` only checked for an error, and RLS refuses by matching no rows                                     | **Deleting someone else's request reported success** to the user while changing nothing                              | app code |
| 7   | Blind voting was enforced only by the interface                                                                      | **Anyone could read the result of a blind vote early**, by querying `votes` or the tally columns with the anon key   | `0022`   |

Number 5 was found only by running against a live project, and only because the
suite kept leaving one user behind: the one who owned a group. The rule now
lives in the DELETE policy, which cascades bypass, so "the owner cannot leave"
still holds while erasure works.

A further issue was a silent one: the guard triggers decided from `auth.uid()`
alone, so a service-role or SQL-editor write to a protected column reported
success and was quietly reverted. Fixed in `0019` by deciding from the
connection's role as well, which required the triggers to be SECURITY INVOKER —
inside a definer function `current_user` is the owner, which would have
disabled the guard for everyone.

Number 6 came from the request-lifecycle suite (`npm run test:lifecycle`) and
is worth stating separately because it is an **application** defect, not a
database one. The policy was correct throughout; the client misread the
result. PostgREST reports an RLS refusal on DELETE as a successful request
that matched zero rows, so `if (error) throw error` passes and the UI shows a
confirmation for a deletion that never happened. Every mutation that RLS can
refuse by filtering now asks for the affected rows back with `.select()` and
treats an empty result as the refusal it is.

The same suite also showed that a Postgres cascade clears the
`purchase_images` rows but cannot reach into Storage, so deleting a request
left its uploaded bytes in the bucket indefinitely — a slow leak of the free
tier's storage quota, and of images the author believed they had deleted.
`deleteRequest()` now reads the paths before removing the row and sweeps the
bucket afterwards.

### Blind voting, and the difference between hiding and enforcing

Number 7 deserves its own section, because it was not a bug in the usual
sense. Every line of it worked as written.

`canSeeResults()` in `src/services/votes.ts` decided whether to draw the vote
split. It got the decision right every time. What it could not do was stop
anyone asking the database directly — and the anon key needed to ask is
inside the app, on the user's phone, by design. Two queries got round it:

```sql
select choice from votes where request_id = '…';          -- count them
select buy_votes, wait_votes from purchase_requests …;    -- or just read it
```

Both were permitted: `votes_select` allowed anyone who could see the request
to see its votes, and the tally lived in ordinary columns on a row the viewer
was entitled to read.

So the feature was not implemented. It was _depicted_. A rule enforced only by
the code that draws the screen is not enforced at all, because the screen is
the one part of the system the user controls.

Migration `0022` moves it into the database:

- **One predicate.** `can_see_vote_results(request_id, user)` is the rule,
  written once. The author sees their own results; a voter sees them once they
  have voted; everyone sees them once voting closes; nobody else does.
- **Individual votes follow it.** `votes_select` now defers to that predicate,
  so counting rows yields nothing. You can always see your own vote.
- **The tally moves out of reach.** While a blind request is open its public
  columns stay at zero and the real numbers live in `blind_tallies`, whose
  only select policy is that same predicate. There is no insert, update or
  delete policy at all, so the only writers are `cast_vote` and
  `retract_vote`.
- **Closing publishes it.** A trigger copies the tally onto the request when
  the status changes, so closed requests behave exactly as before.

One wrinkle worth recording: `has_voted()` is called from the RLS policy on
`votes` and reads `votes`. An invoker-rights function would re-enter the
policy and Postgres would abort with _infinite recursion detected in policy_.
It is `SECURITY DEFINER` so the owner's row-level bypass breaks the cycle.

The client was changed to _stop_ deciding. It reads `blind_tallies` through
an embed and uses whatever comes back; if RLS returned nothing, the zeros
stand and the interface shows its "vote to reveal" state. There is no longer
a second copy of the rule to drift.

`npm run test:voting` asserts all of it, including the case that matters
most: that the hidden numbers really are being kept, and really are
unreadable, at the same moment.

### Realtime

Four tables are published to subscribers: `purchase_requests`,
`blind_tallies`, `comments` and `notifications`. Realtime applies RLS per
subscriber, so a client is only sent rows it could have selected.

The app does not rely on that alone. **A change event is treated as a signal
to refetch, never as data to render** — see the note at the top of
`src/lib/realtime.ts`. Anything that reaches the screen has been through a
normal, policy-checked SELECT. It also means the blind-voting rule needs no
special handling in the realtime path: the refetch answers the question.

The common thread: **every one of these is invisible to a mocked test.** They
only appear when the SQL actually runs.

## What is not covered

Stated plainly, because a security document that claims completeness is not
trustworthy:

- **No penetration test** has been performed.
- **No rate limiting on application endpoints** beyond what Supabase provides.
  A determined script could create many requests. Adding per-user throttles
  would need either a trigger counting recent rows or an Edge Function.
- **No automated content moderation.** Reports are human-reviewed.
- **No 2FA** for admin accounts. Supabase supports MFA; wiring it into the
  dashboard would be a sensible next step.
- **Images in private groups** are protected by path obscurity, not policy (see
  above).
- **The end-to-end auth stack is not verified here.** `rls-local.mjs` proves the
  policies, constraints and functions behave correctly, but it shims the `auth`
  schema. Token issuance, refresh and expiry are only exercised by
  `rls-check.mjs` against a real Supabase project, which has not been run.
- **Concurrency is not exercised.** PGlite is a single session, so the row lock
  in `cast_vote()` is reasoned about rather than raced.
