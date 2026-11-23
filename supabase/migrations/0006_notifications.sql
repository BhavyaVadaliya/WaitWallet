-- =====================================================================
-- WaitWallet · 0006 · Notifications, preferences and push device tokens
-- =====================================================================

create table if not exists public.notifications (
  id          uuid primary key default extensions.gen_random_uuid(),
  user_id     uuid not null references public.profiles (id) on delete cascade,
  actor_id    uuid references public.profiles (id) on delete set null,
  type        public.notification_type not null,
  title       text not null,
  body        text,
  -- Deep-link target, e.g. {"screen":"request","id":"<uuid>"}.
  payload     jsonb not null default '{}'::jsonb,
  request_id  uuid references public.purchase_requests (id) on delete cascade,
  comment_id  uuid references public.comments (id) on delete cascade,
  group_id    uuid references public.groups (id) on delete cascade,
  read_at     timestamptz,
  created_at  timestamptz not null default timezone('utc', now()),
  constraint notifications_title_length check (length(btrim(title)) between 1 and 160)
);

comment on table public.notifications is
  'In-app notification inbox. Push delivery is an optional extra layer: the app is fully usable with in-app notifications alone.';

-- The inbox query: newest first for one user.
create index if not exists notifications_user_idx
  on public.notifications (user_id, created_at desc);
-- The unread badge count.
create index if not exists notifications_unread_idx
  on public.notifications (user_id)
  where read_at is null;

-- ---------------------------------------------------------------------
-- notification_preferences · one row per user, per-channel toggles
-- ---------------------------------------------------------------------
create table if not exists public.notification_preferences (
  user_id        uuid primary key references public.profiles (id) on delete cascade,
  push_enabled   boolean not null default false,
  on_vote        boolean not null default true,
  on_comment     boolean not null default true,
  on_reply       boolean not null default true,
  on_comment_like boolean not null default true,
  on_follow      boolean not null default true,
  on_group_invite boolean not null default true,
  on_group_update boolean not null default true,
  on_voting_closed boolean not null default true,
  on_achievement boolean not null default true,
  quiet_hours_start smallint check (quiet_hours_start between 0 and 23),
  quiet_hours_end   smallint check (quiet_hours_end   between 0 and 23),
  created_at     timestamptz not null default timezone('utc', now()),
  updated_at     timestamptz not null default timezone('utc', now())
);

drop trigger if exists notification_preferences_set_updated_at on public.notification_preferences;
create trigger notification_preferences_set_updated_at
  before update on public.notification_preferences
  for each row execute function public.tg_set_updated_at();

-- ---------------------------------------------------------------------
-- user_devices · Expo / FCM push tokens. Entirely optional: the app
-- never blocks on these being present.
-- ---------------------------------------------------------------------
create table if not exists public.user_devices (
  id          uuid primary key default extensions.gen_random_uuid(),
  user_id     uuid not null references public.profiles (id) on delete cascade,
  push_token  text not null,
  platform    text not null check (platform in ('ios', 'android', 'web')),
  provider    text not null default 'expo' check (provider in ('expo', 'fcm', 'apns')),
  device_name text,
  last_seen_at timestamptz not null default timezone('utc', now()),
  created_at  timestamptz not null default timezone('utc', now()),
  unique (push_token)
);

create index if not exists user_devices_user_idx on public.user_devices (user_id);

-- Extend handle_new_user() so notification preferences exist from day one.
create or replace function public.tg_profiles_seed_notification_prefs()
returns trigger
language plpgsql
security definer
set search_path = public, pg_temp
as $$
begin
  insert into public.notification_preferences (user_id)
  values (new.id)
  on conflict (user_id) do nothing;
  return null;
end;
$$;

drop trigger if exists profiles_seed_notification_prefs on public.profiles;
create trigger profiles_seed_notification_prefs
  after insert on public.profiles
  for each row execute function public.tg_profiles_seed_notification_prefs();
