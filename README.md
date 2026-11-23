# WaitWallet 💚

**Think twice. Buy once.**

WaitWallet is a _social purchase-decision_ app. You post something you are
thinking of buying, say why you want it, and the community votes **BUY 👍** or
**WAIT ⏳** and tells you why. You still make the final call.

> **WaitWallet is not a wallet.** It is not a bank, a payment app, or an expense
> tracker. It never touches money, never connects to an account, and never sees
> a transaction. The only financial figures it holds are the ones you type in
> yourself.

---

## What is in this repository

| Path                   | What it is                                                 |
| ---------------------- | ---------------------------------------------------------- |
| `app/`                 | Expo Router routes — every screen in the mobile app        |
| `src/`                 | Components, features, services, stores, theme, types       |
| `supabase/migrations/` | The full schema: tables, RLS, functions, triggers          |
| `supabase/seed.sql`    | Categories, achievements, settings, game products          |
| `supabase/tests/`      | Row Level Security verification script                     |
| `admin/`               | Separate React + Vite admin dashboard                      |
| `docs/`                | Setup, architecture, security, build and operations guides |

---

## Quick start

```bash
# 1. Install
npm install

# 2. Point the app at a Supabase project (see docs/SETUP.md)
cp .env.example .env
#    …fill in EXPO_PUBLIC_SUPABASE_URL and EXPO_PUBLIC_SUPABASE_ANON_KEY

# 3. Run
npx expo start
```

Without a backend the app shows a setup screen explaining exactly what is
missing, rather than failing silently. The offline purchase advisor works
regardless.

Full instructions, including applying the migrations: **[docs/SETUP.md](docs/SETUP.md)**

---

## What it does

**Ask** — Post a product with photos, price, category, your honest reason, and
how urgent it is. Choose who can vote: everyone, your followers, or one private
group. Set a voting window.

**Vote** — Others vote BUY or WAIT and can explain why. Turn on **blind voting**
and nobody sees the split until they have voted, which stops the crowd following
itself.

**Decide** — When voting closes you record what you actually did: bought it,
skipped it, or still thinking. That builds your decision history.

**Reflect** — Spending insights show how often you wait, where your money goes by
category, and the asking price of what you skipped. (Clearly labelled as an
_estimate_, not verified savings — see below.)

**Plus** — Private groups, comments and replies, follows, a wishlist, an offline
rule-based purchase advisor, a price-guessing game with a leaderboard, in-app
notifications and achievements.

---

## Honesty about the numbers

Two things in this app are easy to overstate, so they are labelled carefully
everywhere they appear:

- **"Estimated spending avoided"** is the asking price of requests you marked as
  _skipped_. It is not verified savings. You may have bought a cheaper
  alternative, bought it later, or never have bought it at all.
- **The purchase advisor** is a transparent rule-based scorer running on your
  device. It is general decision support, **not financial advice**, and it knows
  nothing about your income, debts or circumstances.

Game prices are editorial reference values for gameplay, not live market prices.

---

## Everything is free and open

| Need                             | What this project uses                     | Cost |
| -------------------------------- | ------------------------------------------ | ---- |
| Backend, database, auth, storage | Supabase free tier                         | Free |
| AI                               | None required — the advisor is local rules | Free |
| Analytics                        | Plain SQL queries                          | Free |
| Notifications                    | In-app first; Expo push optional           | Free |
| Images                           | Supabase Storage + user uploads            | Free |
| Builds                           | Local Android build, or EAS free tier      | Free |

No paid APIs, no paid UI kits, no subscriptions. Free-tier limits are documented
in [docs/SETUP.md](docs/SETUP.md#free-tier-limits).

---

## Security in one paragraph

Every table has Row Level Security. Voting, group membership, role management,
game scoring and account deletion go through `SECURITY DEFINER` functions that
re-derive the caller from `auth.uid()` — the client cannot write to those tables
directly, because no policy allows it. None of this is taken on trust:
`npm run test:rls` runs the real migrations on an in-process Postgres and
attacks them as several users (113 assertions), which is how six genuine
policy bugs were found and fixed; `npm run test:voting` adds 49 more aimed
squarely at voting, and `npm run test:lifecycle` does the same to a live
project and its Storage bucket. Blind voting is enforced by the database, not
by the screen: a client that asks for the tally of a blind vote it has not
voted on is refused the rows, not merely shown a different view. A user cannot vote on their own request,
cannot vote twice, cannot join a private group without a valid invite token, and
cannot grant themselves a role. The service-role key appears nowhere in either
app. Details and the reasoning: **[docs/SECURITY.md](docs/SECURITY.md)**.

---

## Commands

```bash
npm start              # Expo dev server
npm run android        # Open on Android
npm run typecheck      # tsc --noEmit
npm run lint           # expo lint
npm run format         # prettier --write .
npm run format:check   # prettier --check . (no writes)
npm test               # Jest (unit)
npm run test:rls       # policies against a real in-process Postgres
npm run test:storage   # Storage security & private bucket verification
npm run test:voting    # voting edge cases, six users, in-process Postgres
npm run test:groups    # private groups & notification authorization (PGlite)
npm run test:lifecycle # create/upload/edit/cancel/delete on a live project
npm run verify         # format:check + typecheck + lint + unit + RLS + storage + voting + groups
npm run admin:dev      # Admin dashboard on :5173
npm run build:apk      # Android APK via EAS
```

---

## Documentation

- **[docs/SETUP.md](docs/SETUP.md)** — Supabase setup, environment, free-tier limits
- **[docs/ARCHITECTURE.md](docs/ARCHITECTURE.md)** — How the code is organised and why
- **[docs/SECURITY.md](docs/SECURITY.md)** — The threat model and every rule enforced
- **[docs/BUILD.md](docs/BUILD.md)** — Expo Go, APK, AAB, iOS
- **[docs/ADMIN.md](docs/ADMIN.md)** — Running the dashboard, roles, first super admin
- **[docs/STATUS.md](docs/STATUS.md)** — What is done, what is not, known limitations

---

## Licence

MIT — see [LICENSE](LICENSE).
