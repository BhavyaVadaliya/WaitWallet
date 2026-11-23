-- =====================================================================
-- WaitWallet · 0008 · Reports, moderation, app settings, audit log
-- =====================================================================

create table if not exists public.reports (
  id            uuid primary key default extensions.gen_random_uuid(),
  reporter_id   uuid references public.profiles (id) on delete set null,
  target_type   public.report_target not null,
  target_id     uuid not null,
  reason_code   text not null check (reason_code in (
                  'spam', 'harassment', 'hate', 'violence', 'nudity',
                  'scam', 'self_harm', 'misinformation', 'other'
                )),
  details       text,
  status        public.report_status not null default 'pending',
  handled_by    uuid references public.profiles (id) on delete set null,
  handled_at    timestamptz,
  resolution_note text,
  created_at    timestamptz not null default timezone('utc', now()),
  updated_at    timestamptz not null default timezone('utc', now()),
  constraint reports_details_length check (details is null or length(details) <= 1000)
);

-- A user may report a given thing once; re-reporting is a no-op upsert.
create unique index if not exists reports_one_per_reporter_idx
  on public.reports (reporter_id, target_type, target_id)
  where reporter_id is not null;

create index if not exists reports_queue_idx on public.reports (status, created_at desc);
create index if not exists reports_target_idx on public.reports (target_type, target_id);

drop trigger if exists reports_set_updated_at on public.reports;
create trigger reports_set_updated_at
  before update on public.reports
  for each row execute function public.tg_set_updated_at();

-- ---------------------------------------------------------------------
-- moderation_actions · append-only record of what staff did and why
-- ---------------------------------------------------------------------
create table if not exists public.moderation_actions (
  id           uuid primary key default extensions.gen_random_uuid(),
  moderator_id uuid references public.profiles (id) on delete set null,
  report_id    uuid references public.reports (id) on delete set null,
  target_type  public.report_target not null,
  target_id    uuid not null,
  action       text not null check (action in (
                 'hide', 'unhide', 'remove', 'restore',
                 'warn', 'suspend', 'unsuspend', 'dismiss_report'
               )),
  note         text,
  created_at   timestamptz not null default timezone('utc', now())
);

create index if not exists moderation_actions_target_idx
  on public.moderation_actions (target_type, target_id, created_at desc);
create index if not exists moderation_actions_moderator_idx
  on public.moderation_actions (moderator_id, created_at desc);

-- ---------------------------------------------------------------------
-- app_settings · remote config. Readable by everyone when is_public.
-- ---------------------------------------------------------------------
create table if not exists public.app_settings (
  key         citext primary key,
  value       jsonb not null,
  description text,
  is_public   boolean not null default false,
  updated_by  uuid references public.profiles (id) on delete set null,
  updated_at  timestamptz not null default timezone('utc', now())
);

drop trigger if exists app_settings_set_updated_at on public.app_settings;
create trigger app_settings_set_updated_at
  before update on public.app_settings
  for each row execute function public.tg_set_updated_at();

-- ---------------------------------------------------------------------
-- audit_logs · append-only. No UPDATE or DELETE policy exists for any
-- role, so entries cannot be rewritten through the API.
-- ---------------------------------------------------------------------
create table if not exists public.audit_logs (
  id          bigint generated always as identity primary key,
  actor_id    uuid references public.profiles (id) on delete set null,
  action      text not null,
  entity_type text,
  entity_id   uuid,
  -- Never log credentials, tokens or raw request bodies here.
  metadata    jsonb not null default '{}'::jsonb,
  ip_address  inet,
  created_at  timestamptz not null default timezone('utc', now())
);

comment on table public.audit_logs is
  'Append-only audit trail. Deliberately has no UPDATE/DELETE RLS policy.';

create index if not exists audit_logs_actor_idx  on public.audit_logs (actor_id, created_at desc);
create index if not exists audit_logs_action_idx on public.audit_logs (action, created_at desc);
create index if not exists audit_logs_entity_idx on public.audit_logs (entity_type, entity_id);
