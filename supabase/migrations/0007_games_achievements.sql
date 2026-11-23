-- =====================================================================
-- WaitWallet · 0007 · Price-guessing game and achievements
-- =====================================================================

-- ---------------------------------------------------------------------
-- price_games · admin-curated products with a KNOWN, SEEDED price.
--
-- These prices are editorial seed data for a guessing game. They are not
-- scraped, not live, and must never be presented as current market
-- prices for a real purchase.
-- ---------------------------------------------------------------------
create table if not exists public.price_games (
  id            uuid primary key default extensions.gen_random_uuid(),
  title         text not null,
  image_url     text,
  category_id   uuid references public.categories (id) on delete set null,
  actual_price  numeric(14, 2) not null check (actual_price > 0 and actual_price < 1e12),
  currency      char(3) not null default 'USD'
                  constraint price_games_currency_shape
                  check (public.is_iso_currency(currency)),
  hint          text,
  difficulty    smallint not null default 2 check (difficulty between 1 and 3),
  is_active     boolean not null default true,
  source_note   text,
  created_by    uuid references public.profiles (id) on delete set null,
  created_at    timestamptz not null default timezone('utc', now()),
  updated_at    timestamptz not null default timezone('utc', now()),
  constraint price_games_title_length check (length(btrim(title)) between 2 and 120)
);

comment on table public.price_games is
  'Seeded game products. actual_price is editorial reference data for scoring only - not a live or verified market price.';

create index if not exists price_games_active_idx on public.price_games (is_active, difficulty);

drop trigger if exists price_games_set_updated_at on public.price_games;
create trigger price_games_set_updated_at
  before update on public.price_games
  for each row execute function public.tg_set_updated_at();

-- ---------------------------------------------------------------------
-- game_sessions / game_scores
--
-- One row per completed five-round run. Rounds are stored as jsonb so a
-- run is a single atomic write and the leaderboard stays cheap to read.
-- ---------------------------------------------------------------------
create table if not exists public.game_scores (
  id             uuid primary key default extensions.gen_random_uuid(),
  user_id        uuid not null references public.profiles (id) on delete cascade,
  score          integer not null check (score between 0 and 500),
  rounds_played  smallint not null default 5 check (rounds_played between 1 and 10),
  accuracy       numeric(5, 2) check (accuracy is null or (accuracy >= 0 and accuracy <= 100)),
  -- [{ "game_id": uuid, "guess": 120.00, "actual": 99.99, "points": 78 }, ...]
  rounds         jsonb not null default '[]'::jsonb,
  -- UTC date this run counts toward; one daily-challenge run per user.
  played_on      date not null default (timezone('utc', now()))::date,
  is_daily       boolean not null default false,
  created_at     timestamptz not null default timezone('utc', now())
);

-- Enforces "one daily challenge per user per UTC day".
create unique index if not exists game_scores_one_daily_per_day_idx
  on public.game_scores (user_id, played_on)
  where is_daily;

create index if not exists game_scores_user_idx on public.game_scores (user_id, created_at desc);
-- Leaderboard: best scores within a period.
create index if not exists game_scores_leaderboard_idx
  on public.game_scores (played_on desc, score desc);

-- ---------------------------------------------------------------------
-- achievements · catalogue, and user_achievements · unlocks
-- ---------------------------------------------------------------------
create table if not exists public.achievements (
  id          uuid primary key default extensions.gen_random_uuid(),
  code        citext not null unique,
  name        text not null,
  description text not null,
  emoji       text not null default '*',
  -- Machine-readable unlock rule, e.g. {"metric":"votes_cast","gte":50}
  rule        jsonb not null default '{}'::jsonb,
  points      integer not null default 10 check (points >= 0),
  is_active   boolean not null default true,
  sort_order  integer not null default 0,
  created_at  timestamptz not null default timezone('utc', now()),
  constraint achievements_code_shape check (code ~ '^[a-z0-9_]+$')
);

create table if not exists public.user_achievements (
  user_id        uuid not null references public.profiles (id) on delete cascade,
  achievement_id uuid not null references public.achievements (id) on delete cascade,
  unlocked_at    timestamptz not null default timezone('utc', now()),
  -- Progress snapshot at unlock time, for display.
  progress       integer not null default 0,
  primary key (user_id, achievement_id)
);

create index if not exists user_achievements_user_idx
  on public.user_achievements (user_id, unlocked_at desc);
