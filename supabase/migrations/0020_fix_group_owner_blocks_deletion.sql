-- =====================================================================
-- WaitWallet · 0020 · Fix: a group owner could not delete their account
-- =====================================================================
-- THE BUG
--
-- tg_group_members_protect_owner stopped the owner's membership row
-- being deleted, so that "leave group" could not orphan a group:
--
--     raise exception 'the group owner cannot leave; transfer
--                      ownership first';
--
-- A trigger cannot tell a user pressing "Leave" from a foreign-key
-- cascade. Deleting a profile cascades to groups (owner_id) and to
-- group_members (user_id) — the trigger fired on those cascaded rows
-- and aborted the whole statement:
--
--     delete from auth.users where id = ...
--       ERROR:  the group owner cannot leave; transfer ownership first
--
-- Impact: ANY USER WHO OWNED A GROUP COULD NOT DELETE THEIR ACCOUNT.
-- public.delete_account() failed, and so did deletion from the admin
-- API. For an app that offers self-service erasure, that is a broken
-- promise as well as a broken feature.
--
-- It stayed hidden because the account-deletion test deleted a user
-- who happened not to own a group. It surfaced when the RLS suite left
-- its group-owning user behind on every run.
--
-- THE FIX
--
-- Move the rule from a trigger to the RLS DELETE policy. Referential
-- actions bypass RLS, so a cascade proceeds untouched, while a user
-- deleting their own membership row is still refused. The trigger
-- keeps the UPDATE half, where no cascade is involved.
-- =====================================================================

-- 1. The trigger no longer touches DELETE.
create or replace function public.tg_group_members_protect_owner()
returns trigger
language plpgsql
as $$
begin
  -- transfer_group_ownership() sets this for its own transaction.
  if coalesce(current_setting('waitwallet.owner_transfer', true), '') = 'on' then
    return new;
  end if;

  if old.role = 'owner' and new.role <> 'owner' then
    raise exception 'the group owner cannot be demoted; transfer ownership first'
      using errcode = 'check_violation';
  end if;

  if new.role = 'owner' and old.role <> 'owner' then
    raise exception 'use transfer_group_ownership() to assign a new owner'
      using errcode = 'check_violation';
  end if;

  return new;
end;
$$;

drop trigger if exists group_members_protect_owner on public.group_members;
create trigger group_members_protect_owner
  before update on public.group_members
  for each row execute function public.tg_group_members_protect_owner();

-- 2. The owner rule now lives in the policy.
--
-- `role <> 'owner'` applies to everyone: an owner cannot leave, and a
-- manager cannot remove them either. Ownership moves only through
-- transfer_group_ownership(), and the group can still be deleted
-- outright by its owner.
drop policy if exists group_members_delete on public.group_members;

create policy group_members_delete on public.group_members
  for delete using (
    role <> 'owner'
    and (
      user_id = auth.uid()
      or public.is_group_manager(group_id)
      or public.is_admin()
    )
  );

comment on policy group_members_delete on public.group_members is
  'Members may leave and managers may remove them, but never the owner. Enforced here rather than in a trigger so that foreign-key cascades - deleting a profile or a group - are not blocked. See migration 0020.';
