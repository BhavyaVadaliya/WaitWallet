-- =====================================================================
-- WaitWallet · test harness · Supabase environment shim
-- =====================================================================
-- The migrations are written for a Supabase database, which provides an
-- `auth` schema, a `storage` schema, the `anon` / `authenticated` roles,
-- and an `extensions` schema. A bare Postgres has none of those.
--
-- This file recreates just enough of that environment for the real,
-- UNMODIFIED migrations to run, so the thing under test is the actual
-- production SQL rather than a simplified copy of it.
--
-- FOR TESTS ONLY. Never run this against a Supabase project - it would
-- collide with the real auth and storage schemas.
-- =====================================================================

create schema if not exists extensions;
create schema if not exists auth;
create schema if not exists storage;

-- Supabase installs these into `extensions`; the migrations reference
-- them schema-qualified, so they must live there.
create extension if not exists pgcrypto with schema extensions;
create extension if not exists citext   with schema extensions;
create extension if not exists pg_trgm  with schema extensions;

-- Supabase puts `extensions` on the database search_path, which is why
-- the migrations can say `citext` rather than `extensions.citext`.
-- Without this the very first citext column fails to resolve.
do $$
begin
  execute format(
    'alter database %I set search_path to "$user", public, extensions',
    current_database()
  );
end;
$$;

set search_path to "$user", public, extensions;

-- ---------------------------------------------------------------------
-- Roles
--
-- Supabase has `anon` for unauthenticated requests and `authenticated`
-- for signed-in ones. PostgREST switches to one of them per request.
-- ---------------------------------------------------------------------
do $$ begin
  create role anon nologin noinherit;
exception when duplicate_object then null; end $$;

do $$ begin
  create role authenticated nologin noinherit;
exception when duplicate_object then null; end $$;

do $$ begin
  create role service_role nologin noinherit bypassrls;
exception when duplicate_object then null; end $$;

-- ---------------------------------------------------------------------
-- auth.users
--
-- Only the columns WaitWallet actually touches. The real table has many
-- more, but handle_new_user() reads just these.
-- ---------------------------------------------------------------------
create table if not exists auth.users (
  id                 uuid primary key default extensions.gen_random_uuid(),
  email              text unique,
  raw_user_meta_data jsonb not null default '{}'::jsonb,
  email_confirmed_at timestamptz,
  confirmed_at       timestamptz,
  created_at         timestamptz not null default timezone('utc', now())
);

-- ---------------------------------------------------------------------
-- auth.uid()
--
-- Mirrors Supabase's own implementation: read the subject claim out of
-- the request-scoped GUC that PostgREST sets from the JWT. The harness
-- sets the same GUC to switch identity between assertions.
-- ---------------------------------------------------------------------
create or replace function auth.uid()
returns uuid
language sql
stable
as $$
  select nullif(
    coalesce(
      nullif(current_setting('request.jwt.claim.sub', true), ''),
      (nullif(current_setting('request.jwt.claims', true), '')::jsonb ->> 'sub')
    ),
    ''
  )::uuid;
$$;

create or replace function auth.role()
returns text
language sql
stable
as $$
  select coalesce(nullif(current_setting('request.jwt.claim.role', true), ''), 'authenticated');
$$;

-- ---------------------------------------------------------------------
-- storage
-- ---------------------------------------------------------------------
create table if not exists storage.buckets (
  id                 text primary key,
  name               text not null,
  public             boolean not null default false,
  file_size_limit    bigint,
  allowed_mime_types text[],
  created_at         timestamptz not null default timezone('utc', now())
);

create table if not exists storage.objects (
  id         uuid primary key default extensions.gen_random_uuid(),
  bucket_id  text references storage.buckets (id),
  name       text not null,
  owner      uuid,
  created_at timestamptz not null default timezone('utc', now())
);

alter table storage.objects enable row level security;

-- Supabase's own definition: everything before the last '/' segment.
create or replace function storage.foldername(name text)
returns text[]
language plpgsql
immutable
as $$
declare
  parts text[];
begin
  select string_to_array(name, '/') into parts;
  return parts[1 : array_length(parts, 1) - 1];
end;
$$;

-- ---------------------------------------------------------------------
-- Grants
--
-- THIS MATTERS FOR TEST VALIDITY. Supabase grants anon and authenticated
-- table-level privileges on `public`, and then relies on RLS to decide
-- what each user may actually touch.
--
-- If the harness skipped these grants, every write would fail with
-- "permission denied for table" and the assertions would pass for
-- entirely the wrong reason - a false green. Granting them makes RLS the
-- only thing standing between a test user and the data, which is exactly
-- what we want to measure.
-- ---------------------------------------------------------------------
grant usage on schema public     to anon, authenticated, service_role;
grant usage on schema extensions to anon, authenticated, service_role;
grant usage on schema storage    to anon, authenticated, service_role;
grant usage on schema auth       to anon, authenticated, service_role;

alter default privileges in schema public
  grant all on tables to anon, authenticated, service_role;
alter default privileges in schema public
  grant all on sequences to anon, authenticated, service_role;
alter default privileges in schema public
  grant all on functions to anon, authenticated, service_role;

grant select on auth.users to authenticated, service_role;
grant all on storage.objects, storage.buckets to anon, authenticated, service_role;
