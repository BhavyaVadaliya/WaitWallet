-- =====================================================================
-- WaitWallet · 0005 · Private groups, membership and invitations
-- =====================================================================

create table if not exists public.groups (
  id            uuid primary key default extensions.gen_random_uuid(),
  owner_id      uuid not null references public.profiles (id) on delete cascade,
  name          text not null,
  description   text,
  avatar_path   text,
  is_private    boolean not null default true,
  -- Any member may invite when true; otherwise only owner/admins may.
  members_can_invite boolean not null default false,
  members_count integer not null default 0 check (members_count >= 0),
  created_at    timestamptz not null default timezone('utc', now()),
  updated_at    timestamptz not null default timezone('utc', now()),
  constraint groups_name_length check (length(btrim(name)) between 2 and 60),
  constraint groups_description_length check (description is null or length(description) <= 500)
);

create index if not exists groups_owner_idx on public.groups (owner_id);
create index if not exists groups_name_trgm_idx
  on public.groups using gin (name extensions.gin_trgm_ops);

drop trigger if exists groups_set_updated_at on public.groups;
create trigger groups_set_updated_at
  before update on public.groups
  for each row execute function public.tg_set_updated_at();

-- Deferred FK from 0003: a group-scoped request belongs to a real group.
do $$ begin
  alter table public.purchase_requests
    add constraint purchase_requests_group_id_fkey
    foreign key (group_id) references public.groups (id) on delete cascade;
exception when duplicate_object then null; end $$;

-- ---------------------------------------------------------------------
-- group_members
-- ---------------------------------------------------------------------
create table if not exists public.group_members (
  group_id   uuid not null references public.groups (id) on delete cascade,
  user_id    uuid not null references public.profiles (id) on delete cascade,
  role       public.group_role not null default 'member',
  joined_at  timestamptz not null default timezone('utc', now()),
  primary key (group_id, user_id)
);

create index if not exists group_members_user_idx on public.group_members (user_id);
-- Exactly one owner row per group.
create unique index if not exists group_members_single_owner_idx
  on public.group_members (group_id)
  where role = 'owner';

-- ---------------------------------------------------------------------
-- group_invitations
--
-- The token is the capability: anyone holding it may redeem the invite
-- via accept_group_invitation(). It is therefore generated server-side
-- and never guessable.
-- ---------------------------------------------------------------------
create table if not exists public.group_invitations (
  id          uuid primary key default extensions.gen_random_uuid(),
  group_id    uuid not null references public.groups (id) on delete cascade,
  inviter_id  uuid not null references public.profiles (id) on delete cascade,
  -- Null invitee = open invite link redeemable by any signed-in user.
  invitee_id  uuid references public.profiles (id) on delete cascade,
  token       text not null unique default encode(extensions.gen_random_bytes(24), 'hex'),
  status      public.invitation_status not null default 'pending',
  max_uses    integer not null default 1 check (max_uses between 1 and 500),
  uses        integer not null default 0 check (uses >= 0),
  expires_at  timestamptz not null default (timezone('utc', now()) + interval '14 days'),
  created_at  timestamptz not null default timezone('utc', now()),
  updated_at  timestamptz not null default timezone('utc', now()),
  constraint group_invitations_uses_within_max check (uses <= max_uses)
);

comment on column public.group_invitations.token is
  'Bearer capability for joining the group. Generated with gen_random_bytes; never derive it from the group id.';

create index if not exists group_invitations_group_idx  on public.group_invitations (group_id, status);
create index if not exists group_invitations_invitee_idx on public.group_invitations (invitee_id, status)
  where invitee_id is not null;

drop trigger if exists group_invitations_set_updated_at on public.group_invitations;
create trigger group_invitations_set_updated_at
  before update on public.group_invitations
  for each row execute function public.tg_set_updated_at();

-- Keep groups.members_count exact.
create or replace function public.tg_group_members_count()
returns trigger
language plpgsql
security definer
set search_path = public, pg_temp
as $$
begin
  if tg_op = 'INSERT' then
    update public.groups g set members_count = g.members_count + 1 where g.id = new.group_id;
  elsif tg_op = 'DELETE' then
    update public.groups g
      set members_count = greatest(g.members_count - 1, 0)
      where g.id = old.group_id;
  end if;
  return null;
end;
$$;

drop trigger if exists group_members_count_trg on public.group_members;
create trigger group_members_count_trg
  after insert or delete on public.group_members
  for each row execute function public.tg_group_members_count();

-- The creator is seeded as owner by create_group(); this guards the
-- invariant if a group is ever inserted directly by an admin tool.
create or replace function public.tg_groups_seed_owner()
returns trigger
language plpgsql
security definer
set search_path = public, pg_temp
as $$
begin
  insert into public.group_members (group_id, user_id, role)
  values (new.id, new.owner_id, 'owner')
  on conflict (group_id, user_id) do update set role = 'owner';
  return null;
end;
$$;

drop trigger if exists groups_seed_owner on public.groups;
create trigger groups_seed_owner
  after insert on public.groups
  for each row execute function public.tg_groups_seed_owner();
