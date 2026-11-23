-- =====================================================================
-- WaitWallet · 0001 · Extensions, enums and shared utility functions
-- =====================================================================
-- Run order matters: every later migration depends on the types and
-- helper triggers declared here.

create extension if not exists "pgcrypto"  with schema extensions;
create extension if not exists "citext"    with schema extensions;
create extension if not exists "pg_trgm"   with schema extensions;

-- ---------------------------------------------------------------------
-- Enumerated types
-- ---------------------------------------------------------------------
do $$ begin
  create type public.app_role as enum ('super_admin', 'moderator', 'analyst');
exception when duplicate_object then null; end $$;

do $$ begin
  create type public.request_visibility as enum ('public', 'followers', 'group');
exception when duplicate_object then null; end $$;

do $$ begin
  create type public.request_status as enum ('open', 'closed', 'decided');
exception when duplicate_object then null; end $$;

do $$ begin
  create type public.decision_outcome as enum ('purchased', 'not_purchased', 'considering');
exception when duplicate_object then null; end $$;

do $$ begin
  create type public.urgency_level as enum ('low', 'medium', 'high');
exception when duplicate_object then null; end $$;

do $$ begin
  create type public.vote_choice as enum ('buy', 'wait');
exception when duplicate_object then null; end $$;

do $$ begin
  create type public.group_role as enum ('owner', 'admin', 'member');
exception when duplicate_object then null; end $$;

do $$ begin
  create type public.invitation_status as enum ('pending', 'accepted', 'declined', 'revoked', 'expired');
exception when duplicate_object then null; end $$;

do $$ begin
  create type public.moderation_status as enum ('visible', 'flagged', 'hidden', 'removed');
exception when duplicate_object then null; end $$;

do $$ begin
  create type public.report_target as enum ('request', 'comment', 'profile', 'group');
exception when duplicate_object then null; end $$;

do $$ begin
  create type public.report_status as enum ('pending', 'reviewing', 'resolved', 'dismissed');
exception when duplicate_object then null; end $$;

do $$ begin
  create type public.notification_type as enum (
    'vote', 'comment', 'reply', 'comment_like', 'follow',
    'group_invite', 'group_update', 'voting_closed',
    'achievement', 'system'
  );
exception when duplicate_object then null; end $$;

do $$ begin
  create type public.profile_visibility as enum ('public', 'followers', 'private');
exception when duplicate_object then null; end $$;

-- ---------------------------------------------------------------------
-- Shared trigger: maintain updated_at in UTC
-- ---------------------------------------------------------------------
create or replace function public.tg_set_updated_at()
returns trigger
language plpgsql
as $$
begin
  new.updated_at := timezone('utc', now());
  return new;
end;
$$;

comment on function public.tg_set_updated_at is
  'Generic BEFORE UPDATE trigger that stamps updated_at with the current UTC time.';

-- ---------------------------------------------------------------------
-- Shared helper: ISO-4217 currency validation
-- ---------------------------------------------------------------------
create or replace function public.is_iso_currency(code text)
returns boolean
language sql
immutable
as $$
  select code is not null and code ~ '^[A-Z]{3}$';
$$;

comment on function public.is_iso_currency is
  'Shape check for ISO-4217 alphabetic currency codes. Not an exhaustive registry check.';
