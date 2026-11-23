-- =====================================================================
-- WaitWallet · 0024 · Group and notification authorization
-- =====================================================================
-- Two core concerns:
--
-- 1. NOTIFICATIONS GATEWAY
--    `notify_user()` exists to decide three things before a notification
--    is written:
--      * never notify someone about their own action;
--      * never notify across a block, in either direction;
--      * respect the recipient's notification preferences.
--
--    The trigger-driven notifications (votes, comments, replies, likes,
--    follows, achievements) all call it. Previously, group invitations,
--    invitation acceptances, and request expirations inserted directly
--    into public.notifications, bypassing preference and block checks.
--    This migration routes all of them through notify_user().
--
--    Furthermore, notify_user() is an internal server-side primitive:
--    direct execution by 'public', 'anon', or 'authenticated' is revoked
--    so clients cannot invoke it via PostgREST RPC to forge notifications.
--    Existing notifications are protected against unauthorized modification:
--    all columns except read_at are immutable.
--
-- 2. GROUPS AND INVITATION AUTHORIZATION
--    * Ownership protection: groups.owner_id is immutable except during
--      an authoritative transfer_group_ownership() transaction. A group
--      manager (admin) cannot steal ownership by updating groups directly.
--    * Block-aware group invitations: an invitation cannot be created
--      or redeemed if a block exists with either the inviter OR the group owner.
--    * Duplicate membership guard: accept_group_invitation() refuses if the
--      caller is already a member, preserving invite uses and avoiding noise.
--    * Invitation tampering guard: bearer tokens, group IDs, and limits
--      cannot be modified by invitees. Invitees can only decline pending invites.
--    * Group activity notifications: posting a visible request into a
--      group notifies other members via notify_user().
-- =====================================================================

-- ---------------------------------------------------------------------
-- 1. Protect notify_user from direct client invocation
-- ---------------------------------------------------------------------
revoke all on function public.notify_user(
  uuid, uuid, public.notification_type, text, text, jsonb, uuid, uuid, uuid
) from public, anon, authenticated;

-- ---------------------------------------------------------------------
-- 2. Guard notifications against field tampering
-- Only read_at may be updated by the recipient (or service role).
-- ---------------------------------------------------------------------
create or replace function public.tg_notifications_protect_fields()
returns trigger
language plpgsql
set search_path = public, pg_temp
as $$
begin
  if public.is_privileged_connection() then
    return new;
  end if;

  if new.id <> old.id
     or new.user_id <> old.user_id
     or new.actor_id is distinct from old.actor_id
     or new.type <> old.type
     or new.title <> old.title
     or new.body is distinct from old.body
     or new.payload is distinct from old.payload
     or new.request_id is distinct from old.request_id
     or new.comment_id is distinct from old.comment_id
     or new.group_id is distinct from old.group_id
     or new.created_at <> old.created_at then
    raise exception 'notification fields other than read_at are immutable'
      using errcode = 'check_violation';
  end if;

  return new;
end;
$$;

drop trigger if exists notifications_protect_fields on public.notifications;
create trigger notifications_protect_fields
  before update on public.notifications
  for each row execute function public.tg_notifications_protect_fields();

comment on function public.tg_notifications_protect_fields is
  'Ensures notification content, actor, type and deep links cannot be altered after creation. Only read_at is mutable.';

-- ---------------------------------------------------------------------
-- 3. Guard groups.owner_id against direct update by managers
-- ---------------------------------------------------------------------
create or replace function public.tg_groups_protect_owner()
returns trigger
language plpgsql
set search_path = public, pg_temp
as $$
begin
  if public.is_privileged_connection() then
    return new;
  end if;

  if coalesce(current_setting('waitwallet.owner_transfer', true), '') = 'on' then
    return new;
  end if;

  if new.owner_id is distinct from old.owner_id then
    if not public.is_super_admin() then
      raise exception 'use transfer_group_ownership() to change a group owner'
        using errcode = 'check_violation';
    end if;
  end if;

  return new;
end;
$$;

drop trigger if exists groups_protect_owner on public.groups;
create trigger groups_protect_owner
  before update on public.groups
  for each row execute function public.tg_groups_protect_owner();

comment on function public.tg_groups_protect_owner is
  'Guards groups.owner_id so group managers cannot reassign ownership via direct UPDATE.';

-- ---------------------------------------------------------------------
-- 4. Guard group invitations against tampering
-- Bearer token, group, and inviter are immutable.
-- Invitees can only decline pending invites and cannot raise limits.
-- ---------------------------------------------------------------------
create or replace function public.tg_group_invitations_guard_update()
returns trigger
language plpgsql
set search_path = public, pg_temp
as $$
begin
  if public.is_privileged_connection() then
    return new;
  end if;

  if new.id <> old.id
     or new.group_id <> old.group_id
     or new.token <> old.token
     or new.inviter_id <> old.inviter_id
     or new.created_at <> old.created_at then
    raise exception 'invitation metadata is immutable'
      using errcode = 'check_violation';
  end if;

  -- An invitee may only transition status from pending to declined.
  if auth.uid() = old.invitee_id and not (
    old.inviter_id = auth.uid() or public.is_group_manager(old.group_id) or public.is_admin()
  ) then
    if new.status <> 'declined'::public.invitation_status or old.status <> 'pending'::public.invitation_status then
      raise exception 'invitees may only decline a pending invitation'
        using errcode = '42501';
    end if;
    if new.uses <> old.uses
       or new.max_uses <> old.max_uses
       or new.expires_at <> old.expires_at
       or new.invitee_id is distinct from old.invitee_id then
      raise exception 'invitees cannot modify invitation limits or expiry'
        using errcode = '42501';
    end if;
  end if;

  return new;
end;
$$;

drop trigger if exists group_invitations_guard_update on public.group_invitations;
create trigger group_invitations_guard_update
  before update on public.group_invitations
  for each row execute function public.tg_group_invitations_guard_update();

comment on function public.tg_group_invitations_guard_update is
  'Prevents invitees or unauthorized users from modifying invitation tokens, target groups, use limits or expiration.';

-- ---------------------------------------------------------------------
-- 5. group_invite · creation with block & duplicate checks
-- ---------------------------------------------------------------------
create or replace function public.create_group_invitation(
  p_group_id   uuid,
  p_invitee    uuid default null,
  p_max_uses   integer default 1,
  p_valid_days integer default 14
)
returns public.group_invitations
language plpgsql
security definer
set search_path = public, pg_temp
as $$
declare
  v_user  uuid := auth.uid();
  v_owner uuid;
  v_row   public.group_invitations;
begin
  if v_user is null then
    raise exception 'authentication required' using errcode = '42501';
  end if;

  if not public.can_invite_to_group(p_group_id, v_user) then
    raise exception 'you are not allowed to invite people to this group'
      using errcode = '42501';
  end if;

  select g.owner_id into v_owner from public.groups g where g.id = p_group_id;
  if not found then
    raise exception 'group not found' using errcode = 'no_data_found';
  end if;

  if p_invitee is not null and public.is_group_member(p_group_id, p_invitee) then
    raise exception 'that person is already a member of this group'
      using errcode = 'unique_violation';
  end if;

  -- Refuse if blocked with either the inviter OR the group owner.
  if p_invitee is not null and (
    public.is_blocked_between(p_invitee, v_user)
    or public.is_blocked_between(p_invitee, v_owner)
  ) then
    raise exception 'that invitation cannot be sent' using errcode = '42501';
  end if;

  insert into public.group_invitations (
    group_id, inviter_id, invitee_id, max_uses, expires_at
  )
  values (
    p_group_id, v_user, p_invitee,
    greatest(1, least(coalesce(p_max_uses, 1), 500)),
    timezone('utc', now()) + make_interval(days => greatest(1, least(coalesce(p_valid_days, 14), 90)))
  )
  returning * into v_row;

  if p_invitee is not null then
    perform public.notify_user(
      p_invitee,
      v_user,
      'group_invite',
      'You have a group invitation',
      'You have been invited to join a private group on WaitWallet.',
      jsonb_build_object('screen', 'group-invitation', 'id', v_row.id),
      null,
      null,
      p_group_id
    );
  end if;

  return v_row;
end;
$$;

revoke all on function public.create_group_invitation(uuid, uuid, integer, integer) from public;
grant execute on function public.create_group_invitation(uuid, uuid, integer, integer) to authenticated;

comment on function public.create_group_invitation is
  'Mints a secure group invitation. Validates inviter permissions, checks existing membership, and respects blocks against inviter and owner.';

-- ---------------------------------------------------------------------
-- 6. accept_group_invitation · redemption with block & duplicate checks
-- ---------------------------------------------------------------------
create or replace function public.accept_group_invitation(p_token text)
returns public.groups
language plpgsql
security definer
set search_path = public, pg_temp
as $$
declare
  v_user uuid := auth.uid();
  v_inv  public.group_invitations;
  v_grp  public.groups;
begin
  if v_user is null then
    raise exception 'authentication required' using errcode = '42501';
  end if;

  select * into v_inv
  from public.group_invitations gi
  where gi.token = p_token
  for update;

  if not found then
    raise exception 'that invitation link is not valid'
      using errcode = 'no_data_found';
  end if;

  if v_inv.status <> 'pending' then
    raise exception 'that invitation is no longer active'
      using errcode = 'check_violation';
  end if;

  if v_inv.expires_at <= timezone('utc', now()) then
    update public.group_invitations
       set status = 'expired'::public.invitation_status
     where id = v_inv.id;
    raise exception 'that invitation has expired' using errcode = 'check_violation';
  end if;

  if v_inv.uses >= v_inv.max_uses then
    update public.group_invitations
       set status = 'revoked'::public.invitation_status
     where id = v_inv.id;
    raise exception 'that invitation has already been used'
      using errcode = 'check_violation';
  end if;

  -- Refuse if already a member: does not consume uses or double-notify.
  if public.is_group_member(v_inv.group_id, v_user) then
    raise exception 'you are already a member of this group'
      using errcode = 'check_violation';
  end if;

  -- A targeted invitation may only be redeemed by its addressee.
  if v_inv.invitee_id is not null and v_inv.invitee_id <> v_user then
    raise exception 'that invitation was issued to someone else'
      using errcode = '42501';
  end if;

  select * into v_grp from public.groups where id = v_inv.group_id;

  -- Refuse if blocked with either the inviter or the group owner.
  if public.is_blocked_between(v_inv.inviter_id, v_user)
     or public.is_blocked_between(v_grp.owner_id, v_user) then
    raise exception 'that invitation is not available to you' using errcode = '42501';
  end if;

  insert into public.group_members (group_id, user_id, role)
  values (v_inv.group_id, v_user, 'member')
  on conflict (group_id, user_id) do nothing;

  update public.group_invitations
     set uses   = v_inv.uses + 1,
         status = case
                    when v_inv.uses + 1 >= v_inv.max_uses
                      then 'accepted'::public.invitation_status
                    else 'pending'::public.invitation_status
                  end
   where id = v_inv.id;

  perform public.notify_user(
    v_inv.inviter_id,
    v_user,
    'group_update',
    'Invitation accepted',
    'Someone joined a group you invited them to.',
    jsonb_build_object('screen', 'group', 'id', v_inv.group_id),
    null,
    null,
    v_inv.group_id
  );

  return v_grp;
end;
$$;

revoke all on function public.accept_group_invitation(text) from public;
grant execute on function public.accept_group_invitation(text) to authenticated;

comment on function public.accept_group_invitation is
  'Redeems a group invitation token. Validates status, expiry, addressee, existing membership, and block restrictions.';

-- ---------------------------------------------------------------------
-- 7. transfer_group_ownership · notify new owner & block check
-- ---------------------------------------------------------------------
create or replace function public.transfer_group_ownership(p_group_id uuid, p_new_owner uuid)
returns void
language plpgsql
security definer
set search_path = public, pg_temp
as $$
declare
  v_user uuid := auth.uid();
  v_grp  public.groups;
begin
  if v_user is null then
    raise exception 'authentication required' using errcode = '42501';
  end if;

  select * into v_grp from public.groups where id = p_group_id;
  if not found then
    raise exception 'group not found' using errcode = 'no_data_found';
  end if;

  if public.group_role_of(p_group_id, v_user) <> 'owner' and not public.is_super_admin(v_user) then
    raise exception 'only the current owner can transfer ownership' using errcode = '42501';
  end if;

  if not public.is_group_member(p_group_id, p_new_owner) then
    raise exception 'the new owner must already be a member of the group'
      using errcode = 'check_violation';
  end if;

  if public.is_blocked_between(v_user, p_new_owner) then
    raise exception 'cannot transfer ownership across a block' using errcode = '42501';
  end if;

  perform set_config('waitwallet.owner_transfer', 'on', true);

  update public.group_members set role = 'admin'
   where group_id = p_group_id and role = 'owner';
  update public.group_members set role = 'owner'
   where group_id = p_group_id and user_id = p_new_owner;
  update public.groups set owner_id = p_new_owner where id = p_group_id;

  perform set_config('waitwallet.owner_transfer', 'off', true);

  perform public.notify_user(
    p_new_owner,
    v_user,
    'group_update',
    'Group ownership transferred',
    'You are now the owner of ' || v_grp.name || '.',
    jsonb_build_object('screen', 'group', 'id', p_group_id),
    null,
    null,
    p_group_id
  );
end;
$$;

revoke all on function public.transfer_group_ownership(uuid, uuid) from public;
grant execute on function public.transfer_group_ownership(uuid, uuid) to authenticated;

comment on function public.transfer_group_ownership is
  'Transfers ownership of a group to an existing member atomically, notifies the new owner, and enforces block boundaries.';

-- ---------------------------------------------------------------------
-- 8. voting_closed · through notify_user gate
-- ---------------------------------------------------------------------
create or replace function public.close_expired_requests()
returns integer
language plpgsql
security definer
set search_path = public, pg_temp
as $$
declare
  v_count integer := 0;
  r       record;
begin
  for r in
    update public.purchase_requests pr
       set status = 'closed'
     where pr.status = 'open'
       and pr.closes_at <= timezone('utc', now())
    returning pr.id, pr.author_id
  loop
    v_count := v_count + 1;

    perform public.notify_user(
      r.author_id,
      null,
      'voting_closed',
      'Voting has ended',
      'Your purchase request has finished collecting votes. Time to decide.',
      jsonb_build_object('screen', 'request', 'id', r.id),
      r.id
    );
  end loop;

  return v_count;
end;
$$;

revoke all on function public.close_expired_requests() from public;
grant execute on function public.close_expired_requests() to authenticated, anon;

comment on function public.close_expired_requests is
  'Idempotent sweeper that closes expired requests and notifies authors through notify_user(). Safe to call opportunistically.';

-- ---------------------------------------------------------------------
-- 9. Group activity announcements for new purchase requests
-- ---------------------------------------------------------------------
create or replace function public.tg_notify_group_request()
returns trigger
language plpgsql
security definer
set search_path = public, pg_temp
as $$
declare
  m record;
begin
  if new.visibility <> 'group' or new.group_id is null then
    return null;
  end if;

  if new.moderation <> 'visible' then
    return null;
  end if;

  for m in
    select gm.user_id
    from public.group_members gm
    where gm.group_id = new.group_id
      and gm.user_id <> new.author_id
  loop
    perform public.notify_user(
      m.user_id,
      new.author_id,
      'group_update',
      'New in your group',
      left(new.title, 120) || ' — someone wants your opinion.',
      jsonb_build_object('screen', 'request', 'id', new.id),
      new.id,
      null,
      new.group_id
    );
  end loop;

  return null;
end;
$$;

drop trigger if exists requests_notify_group on public.purchase_requests;
create trigger requests_notify_group
  after insert on public.purchase_requests
  for each row execute function public.tg_notify_group_request();

comment on function public.tg_notify_group_request is
  'Tells a private group that one of its members has posted something to vote on. Fans out through notify_user() so blocks and per-user preferences still apply.';
