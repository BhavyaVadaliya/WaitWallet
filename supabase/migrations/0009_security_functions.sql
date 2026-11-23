-- =====================================================================
-- WaitWallet · 0009 · Security helper functions
-- =====================================================================
-- Every function here is SECURITY DEFINER with a pinned search_path.
--
-- Why definer: RLS policies that need to consult another RLS-protected
-- table (e.g. "can I see this request? -> am I in its group?") would
-- recurse infinitely if the lookup were itself policy-checked. Wrapping
-- the lookup in a definer function breaks the cycle. Each function is
-- deliberately narrow and returns only a boolean, so it leaks nothing.

-- ---------------------------------------------------------------------
-- Role checks
-- ---------------------------------------------------------------------
create or replace function public.has_role(p_role public.app_role, p_user uuid default auth.uid())
returns boolean
language sql
stable
security definer
set search_path = public, pg_temp
as $$
  select exists (
    select 1 from public.user_roles ur
    where ur.user_id = p_user and ur.role = p_role
  );
$$;

create or replace function public.is_admin(p_user uuid default auth.uid())
returns boolean
language sql
stable
security definer
set search_path = public, pg_temp
as $$
  select exists (
    select 1 from public.user_roles ur
    where ur.user_id = p_user
      and ur.role in ('super_admin', 'moderator')
  );
$$;

create or replace function public.is_super_admin(p_user uuid default auth.uid())
returns boolean
language sql
stable
security definer
set search_path = public, pg_temp
as $$
  select exists (
    select 1 from public.user_roles ur
    where ur.user_id = p_user and ur.role = 'super_admin'
  );
$$;

create or replace function public.is_staff(p_user uuid default auth.uid())
returns boolean
language sql
stable
security definer
set search_path = public, pg_temp
as $$
  select exists (select 1 from public.user_roles ur where ur.user_id = p_user);
$$;

comment on function public.is_admin is
  'True for super_admin or moderator. Used by every staff-only RLS policy. Role rows are only writable through grant_role(), which itself requires super_admin.';

-- ---------------------------------------------------------------------
-- Blocking
-- ---------------------------------------------------------------------
create or replace function public.is_blocked_between(p_a uuid, p_b uuid)
returns boolean
language sql
stable
security definer
set search_path = public, pg_temp
as $$
  select exists (
    select 1 from public.blocks b
    where (b.blocker_id = p_a and b.blocked_id = p_b)
       or (b.blocker_id = p_b and b.blocked_id = p_a)
  );
$$;

comment on function public.is_blocked_between is
  'Blocking is symmetric in effect: if either party blocked the other, neither sees the other content.';

-- ---------------------------------------------------------------------
-- Following
-- ---------------------------------------------------------------------
create or replace function public.is_following(p_follower uuid, p_followee uuid)
returns boolean
language sql
stable
security definer
set search_path = public, pg_temp
as $$
  select exists (
    select 1 from public.follows f
    where f.follower_id = p_follower and f.followee_id = p_followee
  );
$$;

-- ---------------------------------------------------------------------
-- Group membership
-- ---------------------------------------------------------------------
create or replace function public.is_group_member(p_group uuid, p_user uuid default auth.uid())
returns boolean
language sql
stable
security definer
set search_path = public, pg_temp
as $$
  select exists (
    select 1 from public.group_members gm
    where gm.group_id = p_group and gm.user_id = p_user
  );
$$;

create or replace function public.group_role_of(p_group uuid, p_user uuid default auth.uid())
returns public.group_role
language sql
stable
security definer
set search_path = public, pg_temp
as $$
  select gm.role from public.group_members gm
  where gm.group_id = p_group and gm.user_id = p_user;
$$;

create or replace function public.is_group_manager(p_group uuid, p_user uuid default auth.uid())
returns boolean
language sql
stable
security definer
set search_path = public, pg_temp
as $$
  select public.group_role_of(p_group, p_user) in ('owner', 'admin');
$$;

create or replace function public.can_invite_to_group(p_group uuid, p_user uuid default auth.uid())
returns boolean
language sql
stable
security definer
set search_path = public, pg_temp
as $$
  select
    public.is_group_manager(p_group, p_user)
    or (
      public.is_group_member(p_group, p_user)
      and exists (select 1 from public.groups g where g.id = p_group and g.members_can_invite)
    );
$$;

-- ---------------------------------------------------------------------
-- Request visibility · the single source of truth for "who may read
-- this request", reused by the requests, votes and comments policies.
-- ---------------------------------------------------------------------
create or replace function public.can_view_request(p_request uuid, p_user uuid default auth.uid())
returns boolean
language plpgsql
stable
security definer
set search_path = public, pg_temp
as $$
declare
  r record;
begin
  select pr.author_id, pr.visibility, pr.group_id, pr.moderation
    into r
  from public.purchase_requests pr
  where pr.id = p_request;

  if not found then
    return false;
  end if;

  -- The author always sees their own post, even once hidden.
  if r.author_id = p_user then
    return true;
  end if;

  -- Staff see everything, including removed content, for moderation.
  if public.is_admin(p_user) then
    return true;
  end if;

  -- Hidden or removed content is invisible to everyone else.
  if r.moderation in ('hidden', 'removed') then
    return false;
  end if;

  -- A block in either direction hides the content.
  if p_user is not null and public.is_blocked_between(r.author_id, p_user) then
    return false;
  end if;

  return case r.visibility
    when 'public'    then true
    when 'followers' then p_user is not null and public.is_following(p_user, r.author_id)
    when 'group'     then p_user is not null and public.is_group_member(r.group_id, p_user)
    else false
  end;
end;
$$;

comment on function public.can_view_request is
  'Authoritative read-access check for a purchase request. Anonymous callers (p_user is null) only ever see visible public requests.';

-- ---------------------------------------------------------------------
-- Vote eligibility · mirrors the rules enforced inside cast_vote()
-- ---------------------------------------------------------------------
create or replace function public.can_vote_on_request(p_request uuid, p_user uuid default auth.uid())
returns boolean
language plpgsql
stable
security definer
set search_path = public, pg_temp
as $$
declare
  r record;
begin
  if p_user is null then
    return false;
  end if;

  select pr.author_id, pr.status, pr.closes_at
    into r
  from public.purchase_requests pr
  where pr.id = p_request;

  if not found then                      return false; end if;
  if r.author_id = p_user then           return false; end if;  -- no self-voting
  if r.status <> 'open' then             return false; end if;
  if r.closes_at <= timezone('utc', now()) then return false; end if;

  return public.can_view_request(p_request, p_user);
end;
$$;

-- ---------------------------------------------------------------------
-- Profile visibility
-- ---------------------------------------------------------------------
create or replace function public.can_view_profile(p_profile uuid, p_user uuid default auth.uid())
returns boolean
language plpgsql
stable
security definer
set search_path = public, pg_temp
as $$
declare
  v_visibility public.profile_visibility;
begin
  if p_profile = p_user then       return true; end if;
  if public.is_admin(p_user) then  return true; end if;

  select p.visibility into v_visibility from public.profiles p where p.id = p_profile;
  if not found then return false; end if;

  if p_user is not null and public.is_blocked_between(p_profile, p_user) then
    return false;
  end if;

  return case v_visibility
    when 'public'    then true
    when 'followers' then p_user is not null and public.is_following(p_user, p_profile)
    when 'private'   then false
  end;
end;
$$;
