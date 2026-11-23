-- =====================================================================
-- WaitWallet · 0019 · Guard triggers must not neuter the service role
-- =====================================================================
-- THE PROBLEM
--
-- The guard triggers protect columns a user must not write to
-- themselves (moderation, is_suspended, reputation, vote tallies). They
-- decided whether to allow the write with:
--
--     if public.is_admin(auth.uid()) then return new; end if;
--
-- That is right for a request coming through PostgREST with a user's
-- JWT. It is wrong for every other legitimate connection:
--
--   * the service-role key carries no `sub` claim, so auth.uid() is
--     NULL and is_admin(NULL) is false;
--   * the SQL editor and migrations connect as `postgres`, likewise
--     with no auth.uid().
--
-- So a backend job or an operator running
--
--     update public.profiles set is_suspended = true where id = ...
--
-- got "UPDATE 1" and no error, while the trigger quietly put the old
-- value back. A silent no-op is the worst possible failure mode: it
-- looks like it worked.
--
-- (The admin dashboard was never affected, because it goes through
-- moderate_content(), where auth.uid() IS the moderator.)
--
-- THE FIX
--
-- Decide from the ROLE performing the write, in addition to the JWT.
-- That requires the triggers to run as SECURITY INVOKER - the default -
-- because inside a SECURITY DEFINER function current_user is the
-- function's owner, which would be `postgres` for everybody and would
-- disable the guard completely.
--
-- The triggers do not need definer rights: the only privileged thing
-- they do is call is_admin(), which is itself SECURITY DEFINER.
-- =====================================================================

-- A connection that is allowed to write protected columns directly.
-- `authenticated` and `anon` are deliberately absent.
create or replace function public.is_privileged_connection()
returns boolean
language sql
stable
as $$
  select current_user in ('postgres', 'service_role', 'supabase_admin');
$$;

comment on function public.is_privileged_connection is
  'True for server-side connections (service role, SQL editor, migrations). Must only be called from SECURITY INVOKER code: inside a definer function current_user is the owner, not the caller.';


-- ---------------------------------------------------------------------
-- profiles
-- ---------------------------------------------------------------------
create or replace function public.tg_profiles_guard_protected()
returns trigger
language plpgsql
-- SECURITY INVOKER (default), so current_user is the caller's role.
as $$
begin
  if public.is_privileged_connection() or public.is_admin(auth.uid()) then
    return new;
  end if;

  new.moderation      := old.moderation;
  new.is_suspended    := old.is_suspended;
  new.suspended_until := old.suspended_until;
  new.reputation      := old.reputation;
  new.followers_count := old.followers_count;
  new.following_count := old.following_count;
  new.requests_count  := old.requests_count;
  new.votes_count     := old.votes_count;
  return new;
end;
$$;


-- ---------------------------------------------------------------------
-- purchase_requests
-- ---------------------------------------------------------------------
create or replace function public.tg_requests_guard_protected()
returns trigger
language plpgsql
as $$
begin
  -- cast_vote() sets this flag while it legitimately moves tallies.
  if coalesce(current_setting('waitwallet.tally_write', true), '') = 'on' then
    return new;
  end if;

  if public.is_privileged_connection() then
    return new;
  end if;

  new.buy_votes      := old.buy_votes;
  new.wait_votes     := old.wait_votes;
  new.comments_count := old.comments_count;
  new.saves_count    := old.saves_count;

  if not public.is_admin(auth.uid()) then
    new.moderation := old.moderation;
    new.author_id  := old.author_id;
  end if;

  return new;
end;
$$;


-- ---------------------------------------------------------------------
-- comments
-- ---------------------------------------------------------------------
create or replace function public.tg_comments_guard_protected()
returns trigger
language plpgsql
as $$
begin
  if public.is_privileged_connection() then
    return new;
  end if;

  new.likes_count   := old.likes_count;
  new.replies_count := old.replies_count;
  new.request_id    := old.request_id;

  if not public.is_admin(auth.uid()) then
    new.moderation := old.moderation;
    new.author_id  := old.author_id;
  end if;

  if new.body is distinct from old.body then
    new.edited_at := timezone('utc', now());
  end if;

  return new;
end;
$$;
