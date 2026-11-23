-- =====================================================================
-- WaitWallet · 0018 · Fix: three-valued logic hole and enum casts
-- =====================================================================
-- Three defects, all found by executing the SQL rather than reading it.

-- ---------------------------------------------------------------------
-- 1. SECURITY: a non-member could mint an invitation to a private group
--
-- is_group_manager() was:
--
--     select public.group_role_of(p_group, p_user) in ('owner', 'admin')
--
-- For somebody who is not in the group, group_role_of() returns NULL,
-- and `NULL in ('owner','admin')` is NULL - not false.
--
-- That is harmless inside an RLS policy, because a policy only permits
-- on TRUE and treats NULL as a refusal. But create_group_invitation()
-- guards itself with:
--
--     if not public.can_invite_to_group(...) then raise exception ...
--
-- and `not NULL` is NULL, which is not true, so the IF never fired and
-- the function carried on and issued the invitation.
--
-- Exploit: learn a private group's id, mint an open invitation for it,
-- redeem your own invitation, and you are inside a group you were never
-- invited to - reading every group-only purchase request.
--
-- The fix is to make these predicates total. A membership test should
-- answer true or false, never "unknown".
-- ---------------------------------------------------------------------
create or replace function public.is_group_manager(p_group uuid, p_user uuid default auth.uid())
returns boolean
language sql
stable
security definer
set search_path = public, pg_temp
as $$
  -- coalesce: group_role_of() is NULL for a non-member, and
  -- `NULL in (...)` would yield NULL rather than false.
  select coalesce(public.group_role_of(p_group, p_user) in ('owner', 'admin'), false);
$$;

create or replace function public.can_invite_to_group(p_group uuid, p_user uuid default auth.uid())
returns boolean
language sql
stable
security definer
set search_path = public, pg_temp
as $$
  select coalesce(
    public.is_group_manager(p_group, p_user)
    or (
      public.is_group_member(p_group, p_user)
      and exists (select 1 from public.groups g where g.id = p_group and g.members_can_invite)
    ),
    false
  );
$$;


-- ---------------------------------------------------------------------
-- 2. Redeeming an invitation always failed
--
--     ERROR: column "status" is of type invitation_status
--            but expression is of type text
--
-- A CASE expression resolves its own result type before the assignment
-- is considered, so bare 'accepted' / 'pending' literals came out as
-- text. A plain `set status = 'accepted'` works (the literal is typed
-- from the target), which is why the other assignments in this function
-- were fine and only the CASE broke.
--
-- Nobody could join a group at all until this was fixed.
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

  -- A targeted invitation may only be redeemed by its addressee.
  if v_inv.invitee_id is not null and v_inv.invitee_id <> v_user then
    raise exception 'that invitation was issued to someone else'
      using errcode = '42501';
  end if;

  if public.is_blocked_between(v_inv.inviter_id, v_user) then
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

  insert into public.notifications (user_id, actor_id, type, title, body, group_id, payload)
  values (
    v_inv.inviter_id, v_user, 'group_update',
    'Invitation accepted',
    'Someone joined a group you invited them to.',
    v_inv.group_id,
    jsonb_build_object('screen', 'group', 'id', v_inv.group_id)
  );

  select * into v_grp from public.groups where id = v_inv.group_id;
  return v_grp;
end;
$$;

revoke all on function public.accept_group_invitation(text) from public;
grant execute on function public.accept_group_invitation(text) to authenticated;


-- ---------------------------------------------------------------------
-- 3. The same untyped-CASE defect, latent in moderate_content()
--
-- Resolving a report writes reports.status from a CASE. It had not
-- fired yet only because the test that exercised moderation passed no
-- report id. It would have failed the first time a moderator actually
-- closed a report from the dashboard.
-- ---------------------------------------------------------------------
create or replace function public.moderate_content(
  p_target_type public.report_target,
  p_target_id   uuid,
  p_action      text,
  p_note        text default null,
  p_report_id   uuid default null
)
returns void
language plpgsql
security definer
set search_path = public, pg_temp
as $$
declare
  v_actor  uuid := auth.uid();
  v_status public.moderation_status;
begin
  if not public.is_admin(v_actor) then
    raise exception 'moderator privileges required' using errcode = '42501';
  end if;

  v_status := case p_action
    when 'hide'    then 'hidden'::public.moderation_status
    when 'remove'  then 'removed'::public.moderation_status
    when 'unhide'  then 'visible'::public.moderation_status
    when 'restore' then 'visible'::public.moderation_status
    else null
  end;

  if v_status is not null then
    if p_target_type = 'request' then
      update public.purchase_requests set moderation = v_status where id = p_target_id;
    elsif p_target_type = 'comment' then
      update public.comments set moderation = v_status where id = p_target_id;
    elsif p_target_type = 'profile' then
      update public.profiles set moderation = v_status where id = p_target_id;
    end if;
  end if;

  if p_action = 'suspend' then
    update public.profiles
       set is_suspended = true, suspended_until = timezone('utc', now()) + interval '30 days'
     where id = p_target_id;
  elsif p_action = 'unsuspend' then
    update public.profiles set is_suspended = false, suspended_until = null where id = p_target_id;
  end if;

  insert into public.moderation_actions (moderator_id, report_id, target_type, target_id, action, note)
  values (v_actor, p_report_id, p_target_type, p_target_id, p_action, p_note);

  if p_report_id is not null then
    update public.reports
       set status = case
                      when p_action = 'dismiss_report'
                        then 'dismissed'::public.report_status
                      else 'resolved'::public.report_status
                    end,
           handled_by = v_actor,
           handled_at = timezone('utc', now()),
           resolution_note = p_note
     where id = p_report_id;
  end if;

  insert into public.audit_logs (actor_id, action, entity_type, entity_id, metadata)
  values (v_actor, 'moderation.' || p_action, p_target_type::text, p_target_id,
          jsonb_build_object('note', p_note, 'report_id', p_report_id));
end;
$$;

revoke all on function public.moderate_content(public.report_target, uuid, text, text, uuid) from public;
grant execute on function public.moderate_content(public.report_target, uuid, text, text, uuid) to authenticated;
