# Status

An honest account of what is built, what is verified, and what is not.

Last updated: 23 November 2026.

---

## Complete Mobile App UI/UX Redesign (Option 28: Iris & Coral)

The entire mobile application has been visually redesigned based on the Option 28 (Iris & Coral) consumer mobile direction:

- Default theme set to **Light Mode** (`#F7F8FC` background, `#FFFFFF` cards, `#E9EBF2` borders, natural multi-level shadows).
- Centralized color system implemented:
  - Primary Indigo: `#6258E8` | Secondary Lavender: `#EFEEFF` / `#E9E8FF`
  - BUY Green: `#20A875` | Surface: `#E7F7EF`
  - WAIT Coral: `#F16D82` | Surface: `#FFF0F2`
  - High-contrast text: `#20243A` | Secondary: `#73788D` | Muted: `#A0A5B5`
- Redesigned screens & navigation:
  - Splash (`app/index.tsx`) & Welcome (`app/(auth)/welcome.tsx`) with vector `WaitWalletLogo`
  - Onboarding (`app/(auth)/onboarding.tsx`)
  - Auth screens: Sign In, Sign Up, Forgot Password (`app/(auth)/*`)
  - Home Feed (`app/(tabs)/index.tsx`) & Explore (`app/(tabs)/explore.tsx`)
  - Create Purchase Request (`app/(tabs)/create.tsx`)
  - Request Details & Voting (`app/requests/[id]/index.tsx`, `VotePanel.tsx`, `VoteBar.tsx`)
  - Group Hub (`app/(tabs)/groups.tsx`, `app/groups/[id]/index.tsx`)
  - Spending Insights (`app/profile/insights.tsx`)
  - Price Guessing Game (`app/games/*`)
  - Tab Bar navigation with elevated center `(+)` Ask button
- Standalone Android APK built via EAS:
  - Latest Redesigned APK (Commit `7a0f663`): https://expo.dev/artifacts/eas/9SVCr0v8m7oIHhArRiSuTjmpnM4N-2YFFjBaqEyoUGk.apk
  - Build ID: `82acac99-4f88-41dd-8fe7-664f1ded4478` (Status: finished)
  - Build Logs: https://expo.dev/accounts/beastbhavu/projects/waitwallet/builds/82acac99-4f88-41dd-8fe7-664f1ded4478
  - Prior Pre-Redesign Build ID (Deprecated): `590d5c91-b468-4deb-840c-96865c8f036c` (built before UI redesign)

---

## Verified

These were actually run, not assumed:

```
npm run format:check  ✅  clean
npm run typecheck     ✅  clean
npm run lint          ✅  clean, no warnings
npm test              ✅  227 tests, 16 suites, all passing
npm run test:rls      ✅  118 assertions against real Postgres (PGlite)
npm run test:voting   ✅  49 voting edge cases, six users (PGlite)
npm run test:groups   ✅  76 private groups & notification authorization checks (PGlite)
npm run test:auth     ✅  28 passed, 0 failed, 3 skipped (live Supabase)
npm run test:rls:remote ✅  36 assertions with real JWTs (live Supabase)
npm run test:lifecycle ✅  29 passed, 0 failed, 0 skipped (live Supabase + Storage)
npx expo-doctor       ✅  20/20 checks pass
npx expo start        ✅  Metro boots; dev bundle served (17 MB, 4425 modules)
npx expo export       ✅  Android bundle builds (8.9 MB Hermes bytecode)
cd admin && npm run build   ✅  builds (576 KB JS, 165 KB gzipped)
```

Running the database tests found and fixed **seven real bugs plus one silent
failure** that every other gate had passed over — including one that made
posting a request impossible, one that let a stranger into a private group,
one that told users a deletion had succeeded when RLS had refused it, and one
that let anyone read the result of a blind vote early.
Migrations `0016`–`0022` and rewrites of several services are those fixes;
`docs/SECURITY.md` has the detail.

**Blind voting was the significant one.** It was enforced only by the code
that drew the screen, so two one-line queries got round it — and the anon key
needed to run them ships inside the app. Migration `0022` moves the rule into
the database: individual votes are hidden from anyone not entitled to the
result, and a blind request's tally is held outside its public columns until
voting closes. The client no longer decides anything; it reads whatever RLS
hands over.

`npm run test:lifecycle` covers the purchase-request module end to end against
the live project: create, upload an image to Storage and fetch the bytes back,
edit, close voting early, delete, and confirm the uploaded bytes are swept
from the bucket. It also asserts the refusals — that a second user cannot
upload into the author's folder, attach images, edit, close or delete. This is
the first time the image-upload path has ever been executed; until now it was
written and typechecked but never run.

The dev server was started and asked for a real bundle
(`/.expo/.virtual-metro-entry.bundle`), which returned HTTP 200 — so
`npx expo start` is verified end to end, not merely observed to launch.

Two SDK 58 config keys that older guides still recommend were rejected by
`expo-doctor` and removed: `newArchEnabled` (the new architecture is now the
only option) and `android.edgeToEdgeEnabled` (edge-to-edge is always on).

The mobile bundle completing is meaningful: it proves every import across 46
routes and 58 source files resolves, and that the whole tree compiles under
Hermes.

---

## Built

### Screens — 46 routes, 3 layouts

| Area     | Screens                                                                                                          |
| -------- | ---------------------------------------------------------------------------------------------------------------- |
| Auth     | Splash, Welcome, Onboarding (3 slides), Sign up, Sign in, Password recovery, Email verification                  |
| Main     | Home feed, Explore, Search, Categories, Trending, Create, Request detail, Comments, Edit request, Public profile |
| Groups   | List, Create, Detail, Members, Invite, Invitations, Join by link                                                 |
| Personal | Profile, Edit profile, My requests, My votes, Wishlist, Decision history, Spending insights, Achievements        |
| Games    | Hub, Play, Results, Leaderboard                                                                                  |
| Other    | Notifications, Advisor, Report, Settings (+ notifications, privacy, language, blocked, help), Not found          |

Empty, loading (skeleton) and error states are implemented per screen rather
than as a generic placeholder.

### Database — 25 migrations

29 tables, RLS on all of them, 25+ functions, triggers for counters and
notification fan-out, group ownership & invitation protection, storage
access policies (including private group image protection), and a seed file with categories,
achievements, app settings and game products.

### Features

Voting (with blind voting, vote changing, retraction, and explanations),
comments with single-level replies and likes, private groups with token
invitations and role management, follows, blocking, wishlist, reporting and
moderation, in-app notifications with per-type preferences, the offline rule
based advisor, the price game with server-side scoring and a leaderboard,
server-awarded achievements, spending insights, light and dark themes, and
account deletion.

### Admin dashboard

13 pages: dashboard, analytics, users, requests, comments, groups, reports,
categories, game products, notifications, admin users, app settings, audit log.
Three roles, enforced by the database.

---

## Not done, or not verified

Stated plainly, because a status document that claims completeness is not
useful.

### iOS is configured but unverified

Bundle identifier, permission strings and EAS profiles are in place. It has
**not** been built or run on an iOS device or simulator. Doing so needs a Mac
with Xcode 26.4+ or EAS, and a paid Apple Developer membership. Do not treat
iOS as shipped until it has run on hardware.

### Verified against a live Supabase project

The auth flow and the RLS suite have both now been run against a real
project. Real sign-ins, real JWTs, real refresh-token restore, real account
deletion. Three checks are skipped rather than passed — public sign-up,
duplicate-email rejection and requesting a reset email — because the free
tier allows only a few confirmation emails an hour and all three send one.
Turning "Confirm email" off for a test project makes them runnable.

Running live found one more real bug: **a user who owned a group could not
delete their account** (migration `0020`). The owner-protection trigger could
not distinguish "Leave group" from a foreign-key cascade, so profile deletion
aborted. Neither the unit tests nor the local RLS suite caught it, because
every account-deletion test happened to use a user who owned no group.

`0020` has been applied to the live project and confirmed: the three accounts
that were previously stranded all delete cleanly, and both suites now leave
nothing behind. Both harnesses gained a regression test that deletes a user
who _does_ own a group.

### Realtime

Four tables are streamed to clients: `purchase_requests`, `blind_tallies`,
`comments` and `notifications` (migration `0023`). The request detail screen
subscribes to the first three so a tally, a new comment or a closing arrives
without a pull-to-refresh; the tab layout subscribes to the fourth so the
unread badge is live from any tab.

Every subscription invalidates a query rather than writing the payload into
the cache, so what reaches the screen has been through a normal, policy-checked
read. The hook is unit-tested (channel lifecycle, no rebuild on handler
identity, background/foreground), but the **socket itself has not been
exercised against a live project** — that needs `0023` applied and two
devices, and is the one part of this phase still unproven end to end.

### Migrations status on live project

Migrations `0001`–`0024` are applied to the live hosted project
(`https://hghwlfyfkyuackxxhpsk.supabase.co`), including `0021_alternative_upvotes.sql`
(verified: `npm run test:lifecycle` passes 29/29 assertions with 0 skipped),
`0022_blind_voting_enforced.sql` (verified: `blind_tallies` table active),
`0023_realtime.sql`, and `0024_notification_authorization.sql` (verified: 19/19 live checks passing).

Migration `0025_private_storage_access.sql` has been bundled into `supabase/apply-all.sql`
and verified locally (123/123 passing assertions in `npm run test:rls` and 8/8 assertions in `npm run test:storage`), enforcing
`can_view_request()` on `storage.objects` for group-private requests and ensuring `request-images` bucket is private (`public = false`).
Hosted Supabase execution is prepared for Dashboard SQL Editor.

### EAS Project and Android Build

- **EAS Project**: `@beastbhavu/waitwallet` (ID: `fcfb085f-6cd1-4bbf-b71a-5d138f168d4c`).
- **Android APK Build**: Preview build (standalone APK) initiated via EAS Build:
  [https://expo.dev/accounts/beastbhavu/projects/waitwallet/builds/590d5c91-b468-4deb-840c-96865c8f036c](https://expo.dev/accounts/beastbhavu/projects/waitwallet/builds/590d5c91-b468-4deb-840c-96865c8f036c).

### Image handling

Uploads now work against real Storage and are swept when a request is deleted.
Two gaps remain: images are **not resized** before upload, and an upload that
fails mid-way through a multi-image post is counted and reported but not
retried.

### Push notifications

The code path is complete and failure-tolerant, but unexercised: it needs an
EAS project id, a development build and a physical device. In-app notifications
work without any of that.

### Localisation

The language preference is stored and the picker works, but only English copy
exists. Other languages are labelled "not translated yet" rather than pretending
otherwise. There is no i18n framework wired in; adding one would mean
extracting the strings.

### No CI pipeline

`npm run verify` runs everything locally. There is no GitHub Actions workflow.

### Other gaps

- **No rate limiting** beyond what Supabase provides. A script could create many
  requests.
- **No automated content moderation.** Reports are reviewed by people.
- **No 2FA** for admin accounts, though Supabase supports MFA.
- **No offline write queue.** Reads are cached; a mutation with no connection
  fails rather than queueing.
- **No image resizing on upload.** A 5 MB photo is served at 5 MB, which is the
  thing most likely to exhaust the free bandwidth tier.
- **Private group images** are protected by an unguessable path rather than by
  policy, because the bucket is public-read. Documented in `0013_storage.sql`.
- **No penetration test.**

---

## Known trade-offs

These are decisions, not omissions. The reasoning is in
[ARCHITECTURE.md](ARCHITECTURE.md) and [SECURITY.md](SECURITY.md).

- Leaderboard de-duplication happens client-side (no materialised view on the
  free tier).
- Admin analytics scan the most recent 2000 rows rather than the whole table.
- Insights do not convert between currencies, because that would invent a
  number; the UI says so.
- Comment threads are one level deep; a trigger re-points deeper replies.
- Voting is deliberately _not_ optimistic, so the displayed tally is always the
  server's.

---

## Suggested order of work from here

1. Apply `0024_notification_authorization.sql` in the Supabase Dashboard SQL Editor
   and run `node --env-file-if-exists=.env.test.local scripts/verify-live-0024.mjs`.
2. Walk the main flows by hand: sign up, post, vote, comment, decide.
3. Build an Android APK (`npm run build:apk` or `npm run build:apk-local`) and install it on a physical device.
4. Add image resizing on upload — the cheapest large win for bandwidth.
5. Decide on iOS, and budget for the Apple membership if so.
6. Add a CI workflow running `npm run verify`.
7. Extract strings and add an i18n library if other languages matter.
