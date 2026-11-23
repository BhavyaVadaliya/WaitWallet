-- =====================================================================
-- WaitWallet · 0002 · Identity: profiles, roles, preferences, categories
-- =====================================================================

-- ---------------------------------------------------------------------
-- profiles · one row per auth.users row
-- ---------------------------------------------------------------------
create table if not exists public.profiles (
  id                uuid primary key references auth.users (id) on delete cascade,
  username          citext not null unique,
  display_name      text,
  avatar_url        text,
  bio               text,
  country_code      char(2),
  default_currency  char(3) not null default 'USD'
                      constraint profiles_currency_shape check (public.is_iso_currency(default_currency)),
  visibility        public.profile_visibility not null default 'public',
  moderation        public.moderation_status  not null default 'visible',
  is_suspended      boolean not null default false,
  suspended_until   timestamptz,
  onboarding_done   boolean not null default false,
  -- Denormalised counters, maintained by triggers (see 0012).
  followers_count   integer not null default 0 check (followers_count  >= 0),
  following_count   integer not null default 0 check (following_count  >= 0),
  requests_count    integer not null default 0 check (requests_count   >= 0),
  votes_count       integer not null default 0 check (votes_count      >= 0),
  reputation        integer not null default 0,
  created_at        timestamptz not null default timezone('utc', now()),
  updated_at        timestamptz not null default timezone('utc', now()),
  constraint profiles_username_shape
    check (length(username) between 3 and 24 and username ~ '^[a-zA-Z0-9_.]+$'),
  constraint profiles_bio_length check (bio is null or length(bio) <= 280),
  constraint profiles_country_shape
    check (country_code is null or country_code ~ '^[A-Z]{2}$')
);

comment on table public.profiles is
  'Public-facing user profile. Never store email here; email lives in auth.users.';

create index if not exists profiles_username_trgm_idx
  on public.profiles using gin (username extensions.gin_trgm_ops);
create index if not exists profiles_display_name_trgm_idx
  on public.profiles using gin (display_name extensions.gin_trgm_ops);
create index if not exists profiles_created_at_idx on public.profiles (created_at desc);

drop trigger if exists profiles_set_updated_at on public.profiles;
create trigger profiles_set_updated_at
  before update on public.profiles
  for each row execute function public.tg_set_updated_at();

-- ---------------------------------------------------------------------
-- user_roles · staff privileges. Deliberately a separate table so that
-- a normal user can never grant themselves a role by updating profiles.
-- ---------------------------------------------------------------------
create table if not exists public.user_roles (
  user_id     uuid not null references auth.users (id) on delete cascade,
  role        public.app_role not null,
  granted_by  uuid references auth.users (id) on delete set null,
  granted_at  timestamptz not null default timezone('utc', now()),
  primary key (user_id, role)
);

comment on table public.user_roles is
  'Staff role assignments. No self-service policy exists: writes happen only through security-definer functions that already verify a super_admin caller.';

create index if not exists user_roles_role_idx on public.user_roles (role);

-- ---------------------------------------------------------------------
-- user_preferences · per-user app settings
-- ---------------------------------------------------------------------
create table if not exists public.user_preferences (
  user_id                uuid primary key references auth.users (id) on delete cascade,
  theme                  text not null default 'system' check (theme in ('system', 'light', 'dark')),
  language               text not null default 'en' check (language ~ '^[a-z]{2}(-[A-Z]{2})?$'),
  currency               char(3) not null default 'USD'
                           constraint user_preferences_currency_shape
                           check (public.is_iso_currency(currency)),
  blind_voting_default   boolean not null default false,
  show_spending_insights boolean not null default true,
  allow_strangers_vote   boolean not null default true,
  haptics_enabled        boolean not null default true,
  created_at             timestamptz not null default timezone('utc', now()),
  updated_at             timestamptz not null default timezone('utc', now())
);

drop trigger if exists user_preferences_set_updated_at on public.user_preferences;
create trigger user_preferences_set_updated_at
  before update on public.user_preferences
  for each row execute function public.tg_set_updated_at();

-- ---------------------------------------------------------------------
-- categories · admin-managed taxonomy for purchase requests
-- ---------------------------------------------------------------------
create table if not exists public.categories (
  id          uuid primary key default extensions.gen_random_uuid(),
  slug        citext not null unique,
  name        text not null,
  emoji       text not null default '*',
  color       text,
  sort_order  integer not null default 0,
  is_active   boolean not null default true,
  created_at  timestamptz not null default timezone('utc', now()),
  updated_at  timestamptz not null default timezone('utc', now()),
  constraint categories_slug_shape check (slug ~ '^[a-z0-9-]+$')
);

create index if not exists categories_active_sort_idx
  on public.categories (is_active, sort_order);

drop trigger if exists categories_set_updated_at on public.categories;
create trigger categories_set_updated_at
  before update on public.categories
  for each row execute function public.tg_set_updated_at();

-- ---------------------------------------------------------------------
-- Provision a profile + preferences whenever a user signs up.
-- Username is derived from metadata, falling back to a collision-proof
-- generated handle. Runs as definer so it can write regardless of RLS.
-- ---------------------------------------------------------------------
create or replace function public.handle_new_user()
returns trigger
language plpgsql
security definer
set search_path = public, extensions, pg_temp
as $$
declare
  v_base     text;
  v_username text;
  v_suffix   integer := 0;
begin
  v_base := lower(coalesce(
    nullif(trim(new.raw_user_meta_data ->> 'username'), ''),
    nullif(split_part(coalesce(new.email, ''), '@', 1), ''),
    'waiter'
  ));

  -- Strip anything the username CHECK constraint would reject.
  v_base := regexp_replace(v_base, '[^a-z0-9_.]', '', 'g');
  if length(v_base) < 3 then
    v_base := v_base || 'user';
  end if;
  v_base := left(v_base, 20);

  v_username := v_base;
  while exists (select 1 from public.profiles p where p.username = v_username) loop
    v_suffix   := v_suffix + 1;
    v_username := left(v_base, 20) || v_suffix::text;
  end loop;

  insert into public.profiles (id, username, display_name)
  values (
    new.id,
    v_username,
    nullif(trim(new.raw_user_meta_data ->> 'display_name'), '')
  )
  on conflict (id) do nothing;

  insert into public.user_preferences (user_id)
  values (new.id)
  on conflict (user_id) do nothing;

  return new;
end;
$$;

drop trigger if exists on_auth_user_created on auth.users;
create trigger on_auth_user_created
  after insert on auth.users
  for each row execute function public.handle_new_user();
