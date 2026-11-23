# Architecture

How the code is laid out, and the reasoning behind the choices that are not
obvious.

---

## Stack

| Layer        | Choice                                     | Why                               |
| ------------ | ------------------------------------------ | --------------------------------- |
| Framework    | Expo SDK 58, React Native 0.88, React 19.3 | One codebase, free builds         |
| Routing      | Expo Router (file-based)                   | Deep links come free              |
| Backend      | Supabase (Postgres, Auth, Storage)         | Free tier, and RLS does real work |
| Server state | TanStack Query                             | Caching, pagination, invalidation |
| Client state | Zustand                                    | Only auth needs global state      |
| Forms        | React Hook Form + Zod                      | Validation shared with tests      |
| Styling      | StyleSheet + a theme context               | See below                         |
| Icons        | lucide-react-native                        | MIT, tree-shakeable               |
| Animation    | Reanimated 4                               | Runs off the JS thread            |
| Formatting   | Prettier + eslint-config-prettier          | One owner for layout              |

### Formatting and linting

`eslint-config-prettier` is loaded **last** in `eslint.config.js`, which
switches off every ESLint rule that overlaps with Prettier. The division is
clean: ESLint judges correctness, Prettier owns layout, and the two never
disagree. `npm run verify` runs `format:check` first, so a badly formatted file
fails fast and cheaply.

Two deliberate entries in `.prettierignore`:

- **`supabase/migrations/`** — the column alignment in the SQL is intentional,
  and Prettier has no SQL parser.
- **`tsconfig.json`** — Expo rewrites its `include` field and reformats the file
  on every `expo start`, so formatting it only produces a spurious
  `format:check` failure later.

### Responsive layout

`useResponsiveLayout()` (`src/theme/responsive.ts`) is the single place that
answers "how wide is this screen". It caps content at 620pt and centres it,
tightens the gutter below 360pt, and widens the category grid on large
screens.

The cap matters more than it sounds. Letting a phone layout stretch to a
tablet's full width gives you single-line paragraphs and a vote bar a foot
across — technically responsive, visibly wrong. Verified by running the app
and looking at it at 320, 375 and 768pt.

### Interactive regions are siblings, never nested

A card is not one big `Pressable` with the author link and bookmark inside
it. Nesting them is invalid HTML on web, hands a screen reader a button
inside a button, and on native makes the inner and outer press targets
compete for the same touch.

So `RequestCard` lays out three siblings: the author link, the bookmark, and
the body that opens the request. `RequestCard.test.tsx` walks the parent
chain to prove none of them sits inside another.

### Why StyleSheet rather than NativeWind

The brief allowed either. StyleSheet won because NativeWind's compatibility with
React Native 0.88 and the new architecture was an unnecessary risk for a project
that must build on day one. The theme system gives the same benefit — no
hard-coded colours, one place to change — with zero build-time machinery.

---

## Directory layout

```
app/                        Routes. Every file is a screen.
  (auth)/                   Welcome, onboarding, sign-in, sign-up, recovery
  (tabs)/                   Home, Explore, Create, Groups, Profile
  requests/[id]/            Detail, comments, edit
  groups/                   Create, detail, members, invite, join/[token]
  profile/                  Edit, my requests, my votes, wishlist, history,
                            insights, achievements
  games/                    Hub, play, results, leaderboard
  settings/                 Index, notifications, privacy, language, blocked, help
  advisor.tsx, report.tsx, search.tsx, categories.tsx, trending.tsx,
  notifications.tsx, users/[id].tsx, +not-found.tsx

src/
  components/ui/            The design system (Button, Card, VoteBar, …)
  features/                 Feature-specific components and hooks
    advisor/                The offline rule engine
    requests/               RequestCard, image picker, feed hooks
    voting/                 VotePanel and voting mutations
    notifications/          Optional push registration
  services/                 Every Supabase call lives here
  lib/                      Client, query keys, validation, storage adapter
  store/                    Zustand auth store
  theme/                    Palette, tokens, ThemeProvider
  types/                    Database contract and view models
  utils/                    Formatting, errors, haptics
  test-utils/               Mock client and render helper

supabase/
  migrations/               Schema, RLS, functions, triggers (run in order)
  seed.sql                  Reference data + optional demo content
  tests/rls-local.mjs       Security verification, in-process Postgres (CI)
  tests/rls-check.mjs       Same, against a real Supabase project
  tests/supabase-shim.sql   Minimal auth/storage/roles for the local harness

admin/                      Separate React + Vite dashboard
```

**The rule:** nothing under `app/` contains business logic. Routes compose
components and call hooks. That keeps logic testable without a renderer, and
keeps the router free to change.

---

## Data flow

```
Screen  →  feature hook  →  service function  →  Supabase  →  Postgres + RLS
   ↑                                                              │
   └──────────── TanStack Query cache ←───────────────────────────┘
```

Each layer has one job:

- **Services** (`src/services/`) are the only place that builds a Supabase
  query. They take and return plain data and know nothing about React.
- **Hooks** (`src/features/*/hooks.ts`) wrap services in `useQuery` /
  `useMutation` and own cache invalidation.
- **Screens** render. They may hold local UI state (a sheet being open) but no
  fetching logic.

This is why the service tests can mock one module and assert the _shape_ of
every query — which table, which filters, which RPC.

### Query keys

All keys live in `src/lib/query-keys.ts` and are hierarchical:

```ts
qk.requests.all                    // ['requests']
qk.requests.detail(id)             // ['requests', 'detail', id]
qk.requests.feed({ sort, … })      // ['requests', 'feed', {…}]
```

A mutation invalidates `qk.requests.all` and every feed variant refreshes,
without needing to know which filters are mounted.

---

## Four decisions worth explaining

### Voting is never optimistic

Most mutations in this app update the cache immediately. Voting does not. It
waits for the server and writes exactly what the database returned.

That is deliberate. An optimistic increment is wrong whenever the user is
_changing_ a vote — one side must go down as the other goes up — and wrong again
whenever someone else voted in between. The RPC is a single round trip and the
button shows its own pending state, so the interface still feels immediate while
the numbers stay true.

Saving to the wishlist _is_ optimistic, because a bookmark is a boolean the user
owns and a rollback is invisible.

### Realtime is a doorbell, not a delivery

Supabase can push row changes to the client, and the obvious thing to do with
a payload is write it into the query cache. This app does not. Every
subscription does one thing: mark a query stale. The refetch that follows is
an ordinary, policy-checked read.

```
change event ──▶ invalidateQueries ──▶ normal SELECT ──▶ screen
```

Three reasons, in the order they matter:

1. **A payload is a row, not a view of one.** The feed needs the author, the
   category and the images joined on. A raw `purchase_requests` row has none
   of them, so merging one in means half-populated objects and a flicker when
   the real shape arrives.
2. **It keeps one source of truth for what a user may see.** Blind voting is
   the case that makes this concrete: whether a viewer may see a tally depends
   on whether they have voted, which is a question the SELECT answers and a
   change event does not.
3. **Events are missed.** A dropped socket, a backgrounded app, a phone in a
   tunnel. State rebuilt from a stream of deltas drifts; state refetched on a
   nudge cannot.

The cost is one extra round trip per change, on a screen somebody is actively
looking at. That is nothing.

The subscription is also dropped when the app backgrounds and rebuilt when it
returns — a backgrounded socket is paid for, and on iOS may be frozen into a
channel that looks subscribed and delivers nothing. Returning to the
foreground triggers a refresh, since anything that changed while away produced
no event.

### An RLS refusal is not an error, so the client must look for it

PostgREST reports a row-level-security refusal on UPDATE and DELETE as a
_successful_ request that happened to match no rows. There is no error object.
A service written the obvious way —

```ts
const { error } = await supabase.from('purchase_requests').delete().eq('id', id);
if (error) throw error;
```

— therefore reports success when a user tries to delete a request that is not
theirs, and the interface cheerfully confirms a deletion that never happened.

Every mutation that RLS can refuse by filtering asks for the affected rows
back and treats an empty result as the refusal it is:

```ts
const { data, error } = await supabase.from('purchase_requests').delete().eq('id', id).select('id');

if (error) throw error;
if (!data || data.length === 0) throw new Error('…not yours.');
```

`deleteRequest`, `closeRequestEarly`, `deleteAlternative`, `deleteComment`,
`deleteGroup`, `revokeInvitation`, `declineInvitation` and `changeMemberRole`
all do this. The pattern is easy to forget precisely because the happy path
works fine without it, which is why `src/services/__tests__/rls-refusals.test.ts`
checks every one of them.

Note which mutations are _not_ in that list: unfollowing, unblocking,
un-saving and removing an upvote are all scoped to the caller's own id, so a
refusal is impossible and a no-op is the right outcome anyway.

### The feed does not filter by visibility

`fetchRequestPage()` never adds `visibility = 'public'`. The
`can_view_request()` policy already decides what the user may see, including
followers-only and group posts. Duplicating that logic client-side would create
a second source of truth that could drift from the first — and the client's copy
is the one an attacker can edit.

---

## The theme

`src/theme/` has three parts:

- **`palette.ts`** — brand colours, then **semantic tokens** (`surface`,
  `textSecondary`, `buy`, `wait`) for light and dark.
- **`tokens.ts`** — spacing, radii, the type scale, shadows, motion.
- **`index.tsx`** — `ThemeProvider` and `useTheme()`, with the preference
  persisted to AsyncStorage.

Components consume tokens, never raw hex. Dark mode is one map swap, and
`<ThemeProvider forcedScheme="dark">` lets tests assert either theme.

Type is a named scale (`title1`, `headline`, `body`, `caption`) rather than
ad-hoc sizes, which is what keeps 48 screens visually consistent.

---

## Deleting a request has to reach outside Postgres

`purchase_images` rows cascade when a request is deleted, but a Postgres
cascade cannot touch Supabase Storage — the bytes are not in the database.
Left alone, every deleted request would leak its uploaded images into the
bucket forever: a slow drain on the free tier's quota, and images the author
believed they had deleted still being served from a public URL.

`deleteRequest()` therefore reads the storage paths _before_ removing the row,
then sweeps the bucket after. The order matters: if the delete is refused,
nothing has been destroyed. If the sweep fails the call still succeeds, because
the record is already gone and failing would be a lie about what happened —
the orphaned bytes are logged instead.

A database-side alternative (a trigger calling an Edge Function) would be more
robust against a client that dies mid-delete, but needs a deployed function and
a service-role secret in the database. Not worth it at this size.

## Denormalised counters

`purchase_requests.buy_votes`, `comments_count`, `profiles.followers_count` and
friends are maintained by triggers (`0012`).

The trade: writes do slightly more work; reads do far less. A feed card needs no
aggregate query, so the feed is one indexed scan. Every decrement uses
`greatest(x - 1, 0)` so a counter can never go negative, and the vote tallies
are _recomputed_ rather than incremented, which makes them self-healing.

---

## Offline-first pieces

Two features work with no backend at all:

- **The purchase advisor** is a pure function over six answers
  (`src/features/advisor/advisor.ts`). No API, no key, no cost. The whole model
  is visible in one file, which is what makes its output explainable.
- **The setup screen** appears when Supabase is unconfigured, naming what is
  missing instead of failing on the first query.

---

## Testing

| Layer                                        | Approach                                                          |
| -------------------------------------------- | ----------------------------------------------------------------- |
| Pure logic (advisor, formatting, validation) | Direct unit tests, exhaustive where the input space is small      |
| Services                                     | Mock Supabase client; assert the query shape, not just the result |
| Components                                   | React Native Testing Library with real providers                  |
| **Database rules**                           | `npm run test:rls` — real migrations on an in-process Postgres    |

That last row matters, and not theoretically. Mocked tests cannot prove an RLS
policy works — they stub out the very thing under test. When the policies were
finally executed against real Postgres they failed four times, including one
bug that made posting a purchase request impossible and one that let a stranger
into a private group. Every other gate (types, lint, 134 unit tests, a clean
app bundle) had passed. See `docs/SECURITY.md` for the list.

The lesson worth keeping: a mock proves your code calls the database the way
you expect, never that the database agrees.

Two SDK-58 specifics the suite had to accommodate: Reanimated 4 ships a Jest
**resolver** (not a mock), and RNTL v14's `render` is **async**.

---

## Known trade-offs

**Client-side leaderboard aggregation.** `fetchLeaderboard()` over-fetches and
de-duplicates in JS because the free tier has no materialised view. Fine at the
scale a leaderboard is interesting; it would need a view or an Edge Function at
larger scale.

**Analytics scan a bounded window.** The admin dashboard computes over the most
recent 2000 rows rather than the whole table. Exact for that window, cheap, and
honest about it in the UI.

**Mixed currencies are not converted.** Insights only sum requests in the user's
preferred currency. Converting would require a rates API and would invent a
number; the UI says so.

**Single-level comment threads.** A trigger re-points a reply-to-a-reply at the
thread root. This keeps fetching to two queries and avoids unbounded recursion.

**No offline write queue.** Reads are cached by TanStack Query, but a mutation
made with no connection fails rather than queueing.
