-- =====================================================================
-- WaitWallet · 0011 · Transactional RPCs
-- =====================================================================
-- These are the only write paths for voting, group membership, game
-- scoring and role management. Each one re-derives authorisation from
-- auth.uid() and never trusts a caller-supplied actor id.

-- ---------------------------------------------------------------------
-- cast_vote · the transactional voting function
--
-- Guarantees, all inside one statement-level transaction:
--   * the caller is signed in and is not the request author
--   * the request exists, is visible to the caller, is open, not expired
--   * at most one vote row per (request, voter) - enforced by the PK
--   * changing a vote moves both tallies atomically, never double-counts
--   * tallies are recomputed from public.votes, so they cannot drift
--
-- The row lock on purchase_requests serialises concurrent voters, which
-- is what makes "two people vote at the same instant" safe.
-- ---------------------------------------------------------------------
create or replace function public.cast_vote(
  p_request_id uuid,
  p_choice     public.vote_choice,
  p_reason     text default null
)
returns table (
  request_id  uuid,
  buy_votes   integer,
  wait_votes  integer,
  total_votes integer,
  my_choice   public.vote_choice,
  changed     boolean
)
language plpgsql
security definer
set search_path = public, pg_temp
as $$
declare
  v_user     uuid := auth.uid();
  v_req      record;
  v_previous public.vote_choice;
  v_buy      integer;
  v_wait     integer;
begin
  if v_user is null then
    raise exception 'authentication required' using errcode = '42501';
  end if;

  if p_reason is not null and length(p_reason) > 500 then
    raise exception 'vote reason must be 500 characters or fewer'
      using errcode = 'check_violation';
  end if;

  -- Lock the request row: concurrent voters queue here.
  select pr.id, pr.author_id, pr.status, pr.closes_at
    into v_req
  from public.purchase_requests pr
  where pr.id = p_request_id
  for update;

  if not found then
    raise exception 'purchase request % not found', p_request_id
      using errcode = 'no_data_found';
  end if;

  if v_req.author_id = v_user then
    raise exception 'you cannot vote on your own purchase request'
      using errcode = '42501';
  end if;

  if v_req.status <> 'open' then
    raise exception 'voting on this request is closed'
      using errcode = 'check_violation';
  end if;

  if v_req.closes_at <= timezone('utc', now()) then
    raise exception 'the voting period for this request has ended'
      using errcode = 'check_violation';
  end if;

  if not public.can_view_request(p_request_id, v_user) then
    raise exception 'you do not have access to this purchase request'
      using errcode = '42501';
  end if;

  select v.choice into v_previous
  from public.votes v
  where v.request_id = p_request_id and v.voter_id = v_user;

  -- One row per voter: an existing vote is updated, never duplicated.
  insert into public.votes (request_id, voter_id, choice, reason)
  values (p_request_id, v_user, p_choice, nullif(btrim(coalesce(p_reason, '')), ''))
  on conflict (request_id, voter_id) do update
    set choice     = excluded.choice,
        reason     = excluded.reason,
        updated_at = timezone('utc', now());

  -- Recompute from the source of truth rather than applying a delta, so
  -- the tallies are self-healing even if a row is ever changed directly.
  select
    count(*) filter (where v.choice = 'buy'),
    count(*) filter (where v.choice = 'wait')
    into v_buy, v_wait
  from public.votes v
  where v.request_id = p_request_id;

  perform set_config('waitwallet.tally_write', 'on', true);
  update public.purchase_requests pr
     set buy_votes = v_buy, wait_votes = v_wait
   where pr.id = p_request_id;
  perform set_config('waitwallet.tally_write', 'off', true);

  return query
    select p_request_id, v_buy, v_wait, v_buy + v_wait, p_choice,
           (v_previous is not null and v_previous is distinct from p_choice);
end;
$$;

revoke all on function public.cast_vote(uuid, public.vote_choice, text) from public;
grant execute on function public.cast_vote(uuid, public.vote_choice, text) to authenticated;

comment on function public.cast_vote is
  'The only supported way to vote. Validates authorship, visibility and the voting window, then updates tallies atomically under a row lock.';


-- ---------------------------------------------------------------------
-- retract_vote
-- ---------------------------------------------------------------------
create or replace function public.retract_vote(p_request_id uuid)
returns table (buy_votes integer, wait_votes integer, total_votes integer)
language plpgsql
security definer
set search_path = public, pg_temp
as $$
declare
  v_user uuid := auth.uid();
  v_buy  integer;
  v_wait integer;
  v_open boolean;
begin
  if v_user is null then
    raise exception 'authentication required' using errcode = '42501';
  end if;

  select (pr.status = 'open' and pr.closes_at > timezone('utc', now()))
    into v_open
  from public.purchase_requests pr
  where pr.id = p_request_id
  for update;

  if not found then
    raise exception 'purchase request % not found', p_request_id
      using errcode = 'no_data_found';
  end if;

  if not v_open then
    raise exception 'voting on this request is closed' using errcode = 'check_violation';
  end if;

  delete from public.votes v
  where v.request_id = p_request_id and v.voter_id = v_user;

  select
    count(*) filter (where v.choice = 'buy'),
    count(*) filter (where v.choice = 'wait')
    into v_buy, v_wait
  from public.votes v
  where v.request_id = p_request_id;

  perform set_config('waitwallet.tally_write', 'on', true);
  update public.purchase_requests pr
     set buy_votes = v_buy, wait_votes = v_wait
   where pr.id = p_request_id;
  perform set_config('waitwallet.tally_write', 'off', true);

  return query select v_buy, v_wait, v_buy + v_wait;
end;
$$;

revoke all on function public.retract_vote(uuid) from public;
grant execute on function public.retract_vote(uuid) to authenticated;


-- ---------------------------------------------------------------------
-- record_decision · the author's final call. Only the author may set it.
-- ---------------------------------------------------------------------
create or replace function public.record_decision(
  p_request_id uuid,
  p_decision   public.decision_outcome,
  p_note       text default null
)
returns public.purchase_requests
language plpgsql
security definer
set search_path = public, pg_temp
as $$
declare
  v_user uuid := auth.uid();
  v_row  public.purchase_requests;
begin
  if v_user is null then
    raise exception 'authentication required' using errcode = '42501';
  end if;

  select * into v_row from public.purchase_requests pr
  where pr.id = p_request_id for update;

  if not found then
    raise exception 'purchase request % not found', p_request_id
      using errcode = 'no_data_found';
  end if;

  if v_row.author_id <> v_user then
    raise exception 'only the author decides the outcome of their request'
      using errcode = '42501';
  end if;

  update public.purchase_requests pr
     set decision      = p_decision,
         decided_at    = timezone('utc', now()),
         decision_note = nullif(btrim(coalesce(p_note, '')), ''),
         status        = 'decided'
   where pr.id = p_request_id
   returning * into v_row;

  return v_row;
end;
$$;

revoke all on function public.record_decision(uuid, public.decision_outcome, text) from public;
grant execute on function public.record_decision(uuid, public.decision_outcome, text) to authenticated;


-- ---------------------------------------------------------------------
-- close_expired_requests · idempotent sweeper. Safe to call from a cron
-- job, an edge function, or opportunistically from the client.
-- ---------------------------------------------------------------------
create or replace function public.close_expired_requests()
returns integer
language plpgsql
security definer
set search_path = public, pg_temp
as $$
declare
  v_count integer;
begin
  with closed as (
    update public.purchase_requests pr
       set status = 'closed'
     where pr.status = 'open'
       and pr.closes_at <= timezone('utc', now())
    returning pr.id, pr.author_id
  )
  insert into public.notifications (user_id, type, title, body, request_id, payload)
  select c.author_id,
         'voting_closed',
         'Voting has ended',
         'Your purchase request has finished collecting votes. Time to decide.',
         c.id,
         jsonb_build_object('screen', 'request', 'id', c.id)
  from closed c;

  get diagnostics v_count = row_count;
  return v_count;
end;
$$;


-- ---------------------------------------------------------------------
-- Groups
-- ---------------------------------------------------------------------
create or replace function public.create_group(
  p_name        text,
  p_description text default null,
  p_is_private  boolean default true
)
returns public.groups
language plpgsql
security definer
set search_path = public, pg_temp
as $$
declare
  v_user uuid := auth.uid();
  v_row  public.groups;
begin
  if v_user is null then
    raise exception 'authentication required' using errcode = '42501';
  end if;

  insert into public.groups (owner_id, name, description, is_private)
  values (v_user, btrim(p_name), nullif(btrim(coalesce(p_description, '')), ''), p_is_private)
  returning * into v_row;

  -- The owner membership row is created by the groups_seed_owner trigger.
  return v_row;
end;
$$;

revoke all on function public.create_group(text, text, boolean) from public;
grant execute on function public.create_group(text, text, boolean) to authenticated;


create or replace function public.create_group_invitation(
  p_group_id  uuid,
  p_invitee   uuid default null,
  p_max_uses  integer default 1,
  p_valid_days integer default 14
)
returns public.group_invitations
language plpgsql
security definer
set search_path = public, pg_temp
as $$
declare
  v_user uuid := auth.uid();
  v_row  public.group_invitations;
begin
  if v_user is null then
    raise exception 'authentication required' using errcode = '42501';
  end if;

  if not public.can_invite_to_group(p_group_id, v_user) then
    raise exception 'you are not allowed to invite people to this group'
      using errcode = '42501';
  end if;

  if p_invitee is not null and public.is_group_member(p_group_id, p_invitee) then
    raise exception 'that person is already a member of this group'
      using errcode = 'unique_violation';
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
    insert into public.notifications (user_id, actor_id, type, title, body, group_id, payload)
    values (
      p_invitee, v_user, 'group_invite',
      'You have a group invitation',
      'You have been invited to join a private group on WaitWallet.',
      p_group_id,
      jsonb_build_object('screen', 'group-invitation', 'id', v_row.id)
    );
  end if;

  return v_row;
end;
$$;

revoke all on function public.create_group_invitation(uuid, uuid, integer, integer) from public;
grant execute on function public.create_group_invitation(uuid, uuid, integer, integer) to authenticated;


-- Redeem an invite token. This is the ONLY way to become a member of a
-- private group, which is why group_members has no INSERT policy.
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
    update public.group_invitations set status = 'expired' where id = v_inv.id;
    raise exception 'that invitation has expired' using errcode = 'check_violation';
  end if;

  if v_inv.uses >= v_inv.max_uses then
    update public.group_invitations set status = 'revoked' where id = v_inv.id;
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
         status = case when v_inv.uses + 1 >= v_inv.max_uses then 'accepted' else 'pending' end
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


create or replace function public.transfer_group_ownership(p_group_id uuid, p_new_owner uuid)
returns void
language plpgsql
security definer
set search_path = public, pg_temp
as $$
declare
  v_user uuid := auth.uid();
begin
  if v_user is null then
    raise exception 'authentication required' using errcode = '42501';
  end if;

  if public.group_role_of(p_group_id, v_user) <> 'owner' and not public.is_super_admin(v_user) then
    raise exception 'only the current owner can transfer ownership' using errcode = '42501';
  end if;

  if not public.is_group_member(p_group_id, p_new_owner) then
    raise exception 'the new owner must already be a member of the group'
      using errcode = 'check_violation';
  end if;

  -- Signal the owner-protection trigger that this handover is legitimate.
  -- Scoped to the current transaction (the `true` argument), so it cannot
  -- leak into any other statement on this connection.
  perform set_config('waitwallet.owner_transfer', 'on', true);

  update public.group_members set role = 'admin'
   where group_id = p_group_id and role = 'owner';
  update public.group_members set role = 'owner'
   where group_id = p_group_id and user_id = p_new_owner;
  update public.groups set owner_id = p_new_owner where id = p_group_id;

  perform set_config('waitwallet.owner_transfer', 'off', true);
end;
$$;

revoke all on function public.transfer_group_ownership(uuid, uuid) from public;
grant execute on function public.transfer_group_ownership(uuid, uuid) to authenticated;


-- ---------------------------------------------------------------------
-- submit_game_run · scores are computed from the seeded answer key on
-- the server. The client sends guesses only; it cannot post a score.
-- ---------------------------------------------------------------------
create or replace function public.submit_game_run(
  p_rounds   jsonb,          -- [{"game_id":"<uuid>","guess":123.45}, ...]
  p_is_daily boolean default false
)
returns public.game_scores
language plpgsql
security definer
set search_path = public, pg_temp
as $$
declare
  v_user    uuid := auth.uid();
  v_round   jsonb;
  v_game    public.price_games;
  v_guess   numeric(14, 2);
  v_error   numeric;
  v_points  integer;
  v_total   integer := 0;
  v_count   integer := 0;
  v_acc_sum numeric := 0;
  v_detail  jsonb := '[]'::jsonb;
  v_row     public.game_scores;
begin
  if v_user is null then
    raise exception 'authentication required' using errcode = '42501';
  end if;

  if jsonb_typeof(p_rounds) <> 'array' or jsonb_array_length(p_rounds) = 0 then
    raise exception 'at least one round is required' using errcode = 'check_violation';
  end if;

  if jsonb_array_length(p_rounds) > 10 then
    raise exception 'a run may contain at most 10 rounds' using errcode = 'check_violation';
  end if;

  for v_round in select * from jsonb_array_elements(p_rounds) loop
    select * into v_game
    from public.price_games pg
    where pg.id = (v_round ->> 'game_id')::uuid and pg.is_active;

    if not found then
      raise exception 'unknown game product %', v_round ->> 'game_id'
        using errcode = 'no_data_found';
    end if;

    v_guess := greatest((v_round ->> 'guess')::numeric, 0);

    -- Relative error, capped at 1 (a wildly wrong guess scores zero).
    v_error  := least(abs(v_guess - v_game.actual_price) / nullif(v_game.actual_price, 0), 1);
    v_points := greatest(0, round((1 - v_error) * 100))::integer;

    v_total   := v_total + v_points;
    v_count   := v_count + 1;
    v_acc_sum := v_acc_sum + (1 - v_error) * 100;

    v_detail := v_detail || jsonb_build_object(
      'game_id', v_game.id,
      'title',   v_game.title,
      'guess',   v_guess,
      'actual',  v_game.actual_price,
      'currency', v_game.currency,
      'points',  v_points
    );
  end loop;

  insert into public.game_scores (user_id, score, rounds_played, accuracy, rounds, is_daily)
  values (
    v_user,
    least(v_total, 500),
    v_count,
    round(v_acc_sum / nullif(v_count, 0), 2),
    v_detail,
    coalesce(p_is_daily, false)
  )
  returning * into v_row;

  return v_row;
exception
  when unique_violation then
    raise exception 'you have already played today''s daily challenge'
      using errcode = 'unique_violation';
end;
$$;

revoke all on function public.submit_game_run(jsonb, boolean) from public;
grant execute on function public.submit_game_run(jsonb, boolean) to authenticated;


-- ---------------------------------------------------------------------
-- Role management · a super_admin is required to grant or revoke. There
-- is no code path by which a user can grant themselves a role.
-- ---------------------------------------------------------------------
create or replace function public.grant_role(p_user uuid, p_role public.app_role)
returns void
language plpgsql
security definer
set search_path = public, pg_temp
as $$
declare
  v_actor uuid := auth.uid();
begin
  if not public.is_super_admin(v_actor) then
    raise exception 'only a super admin can grant roles' using errcode = '42501';
  end if;

  insert into public.user_roles (user_id, role, granted_by)
  values (p_user, p_role, v_actor)
  on conflict (user_id, role) do nothing;

  insert into public.audit_logs (actor_id, action, entity_type, entity_id, metadata)
  values (v_actor, 'role.grant', 'user', p_user, jsonb_build_object('role', p_role));
end;
$$;

create or replace function public.revoke_role(p_user uuid, p_role public.app_role)
returns void
language plpgsql
security definer
set search_path = public, pg_temp
as $$
declare
  v_actor uuid := auth.uid();
begin
  if not public.is_super_admin(v_actor) then
    raise exception 'only a super admin can revoke roles' using errcode = '42501';
  end if;

  -- Refuse to remove the last super admin: that would lock everyone out.
  if p_role = 'super_admin'
     and (select count(*) from public.user_roles where role = 'super_admin') <= 1 then
    raise exception 'cannot revoke the last remaining super admin'
      using errcode = 'check_violation';
  end if;

  delete from public.user_roles where user_id = p_user and role = p_role;

  insert into public.audit_logs (actor_id, action, entity_type, entity_id, metadata)
  values (v_actor, 'role.revoke', 'user', p_user, jsonb_build_object('role', p_role));
end;
$$;

revoke all on function public.grant_role(uuid, public.app_role)  from public;
revoke all on function public.revoke_role(uuid, public.app_role) from public;
grant execute on function public.grant_role(uuid, public.app_role)  to authenticated;
grant execute on function public.revoke_role(uuid, public.app_role) to authenticated;


-- ---------------------------------------------------------------------
-- delete_account · GDPR-style self-service erasure. Deleting the
-- auth.users row cascades to profiles and everything owned by it.
-- ---------------------------------------------------------------------
create or replace function public.delete_account()
returns void
language plpgsql
security definer
set search_path = public, auth, pg_temp
as $$
declare
  v_user uuid := auth.uid();
begin
  if v_user is null then
    raise exception 'authentication required' using errcode = '42501';
  end if;

  insert into public.audit_logs (actor_id, action, entity_type, entity_id, metadata)
  values (v_user, 'account.delete', 'user', v_user, '{"initiated_by":"self"}'::jsonb);

  delete from auth.users where id = v_user;
end;
$$;

revoke all on function public.delete_account() from public;
grant execute on function public.delete_account() to authenticated;


-- ---------------------------------------------------------------------
-- Moderation helper used by the admin dashboard.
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
       set status = case when p_action = 'dismiss_report' then 'dismissed' else 'resolved' end,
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
