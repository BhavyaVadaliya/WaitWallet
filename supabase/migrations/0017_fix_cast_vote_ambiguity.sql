-- =====================================================================
-- WaitWallet · 0017 · Fix: ambiguous column reference in cast_vote
-- =====================================================================
-- THE BUG
--
-- cast_vote() is declared RETURNS TABLE (request_id uuid, buy_votes int,
-- wait_votes int, total_votes int, my_choice vote_choice, changed bool).
--
-- In PL/pgSQL those output columns are also VARIABLES inside the
-- function body. So this statement:
--
--     insert into public.votes (request_id, voter_id, choice, reason)
--     ...
--     on conflict (request_id, voter_id) do update
--
-- has two possible meanings for `request_id`: the OUT variable, or the
-- column of public.votes. Postgres refuses to guess:
--
--     ERROR 42702: column reference "request_id" is ambiguous
--     DETAIL:  It could refer to either a PL/pgSQL variable or a
--              table column.
--
-- Impact: every single vote failed. The ON CONFLICT target cannot be
-- schema-qualified, so this could not be worked around at the call
-- site - the function itself had to be fixed.
--
-- Unit tests could not catch this: they mock the Supabase client, so
-- the function body was never executed. It only appears when the SQL
-- actually runs.
--
-- THE FIX
--
-- `#variable_conflict use_column` tells PL/pgSQL that where a name is
-- both a variable and a column, the COLUMN wins. That is what we want
-- everywhere in these two functions: the OUT parameters are only ever
-- written via RETURN QUERY, never read, while every bare identifier in
-- a DML statement is meant to be a column.
--
-- The alternative - renaming the OUT columns - would change the shape
-- of the JSON the client receives, so it is the worse fix.
-- =====================================================================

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
#variable_conflict use_column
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


-- retract_vote has the same class of collision: buy_votes / wait_votes /
-- total_votes are OUT variables and also columns of purchase_requests.
create or replace function public.retract_vote(p_request_id uuid)
returns table (buy_votes integer, wait_votes integer, total_votes integer)
language plpgsql
security definer
set search_path = public, pg_temp
as $$
#variable_conflict use_column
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
