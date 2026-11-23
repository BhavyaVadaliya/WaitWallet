-- =====================================================================
-- WaitWallet · 0022 · Blind voting enforced by the database
-- =====================================================================
-- Until now "blind voting" was a client-side courtesy and nothing more.
-- Two ways round it, both available to anyone holding the anon key —
-- which ships inside the app:
--
--   1. `select choice from votes where request_id = …` and count them.
--      `votes_select` allowed this to anyone who could see the request.
--   2. `select buy_votes, wait_votes from purchase_requests where id = …`
--      The tally sat in plain columns on a row the viewer may read.
--
-- `canSeeResults()` in src/services/votes.ts gated the *interface*; it
-- could not gate the data. A feature whose rule is enforced only by the
-- code that draws the screen is not enforced at all.
--
-- This migration moves the rule into the database:
--
--   * a single predicate, `can_see_vote_results()`, decides who may see
--     a tally, and both the policy layer and the RPCs use it;
--   * individual vote rows are hidden from anyone that predicate
--     refuses, so counting them is no longer possible;
--   * while a blind request is open its public tally columns stay at
--     zero, and the real numbers live in `blind_tallies`, which is
--     readable only through that same predicate;
--   * when the request closes the numbers are published onto the row,
--     so closed requests behave exactly as they do today.
--
-- The author always sees their own results, and a voter sees the tally
-- the moment they have voted - which is the point of blind voting, not
-- secrecy for its own sake.

-- ---------------------------------------------------------------------
-- Who has voted. SECURITY DEFINER on purpose: this is called from the
-- RLS policy on `votes`, so an invoker-rights function reading `votes`
-- would re-enter that policy and Postgres would abort with "infinite
-- recursion detected". The owner bypasses RLS, which breaks the cycle.
-- ---------------------------------------------------------------------
create or replace function public.has_voted(
  p_request uuid,
  p_user    uuid default auth.uid()
)
returns boolean
language sql
stable
security definer
set search_path = public, pg_temp
as $$
  select exists (
    select 1 from public.votes v
    where v.request_id = p_request and v.voter_id = p_user
  );
$$;

comment on function public.has_voted is
  'Whether a user has voted on a request. SECURITY DEFINER so it can be called from the RLS policy on votes without recursing into it.';

-- ---------------------------------------------------------------------
-- The one place the blind-voting rule is written down.
-- ---------------------------------------------------------------------
create or replace function public.can_see_vote_results(
  p_request uuid,
  p_user    uuid default auth.uid()
)
returns boolean
language plpgsql
stable
security definer
set search_path = public, pg_temp
as $$
declare
  r record;
begin
  select pr.author_id, pr.blind_voting, pr.status, pr.closes_at
    into r
  from public.purchase_requests pr
  where pr.id = p_request;

  if not found then
    return false;
  end if;

  -- You cannot see results for something you cannot see at all.
  if not public.can_view_request(p_request, p_user) then
    return false;
  end if;

  -- Ordinary requests show their tally to every viewer.
  if not coalesce(r.blind_voting, false) then
    return true;
  end if;

  if p_user is not null and r.author_id = p_user then
    return true;
  end if;

  -- `closes_at` is checked as well as `status`, because the sweeper
  -- that flips the status runs on a schedule: between expiry and the
  -- next sweep the request is effectively closed and the result should
  -- not still be hidden.
  if r.status <> 'open' or r.closes_at <= timezone('utc', now()) then
    return true;
  end if;

  if public.is_admin(p_user) then
    return true;
  end if;

  return public.has_voted(p_request, p_user);
end;
$$;

comment on function public.can_see_vote_results is
  'The blind-voting rule. True when the viewer may see the tally and the individual votes: always for an open vote, and for a blind one only once they have voted, or if they are the author, an admin, or the request has closed.';

-- ---------------------------------------------------------------------
-- Individual votes follow the same rule.
--
-- You can always see your own vote - otherwise the app could not show
-- you what you picked - but other people's votes, and the written
-- reasons attached to them, are hidden until the tally is.
-- ---------------------------------------------------------------------
drop policy if exists votes_select on public.votes;
create policy votes_select on public.votes
  for select using (
    voter_id = auth.uid()
    or public.can_see_vote_results(request_id)
  );

-- ---------------------------------------------------------------------
-- Where a blind tally lives while the request is open.
-- ---------------------------------------------------------------------
create table if not exists public.blind_tallies (
  request_id uuid primary key
    references public.purchase_requests (id) on delete cascade,
  buy_votes  integer not null default 0 check (buy_votes >= 0),
  wait_votes integer not null default 0 check (wait_votes >= 0),
  updated_at timestamptz not null default timezone('utc', now())
);

comment on table public.blind_tallies is
  'The running tally of a blind request while it is open. purchase_requests.buy_votes/wait_votes stay at zero until the request closes, so a client cannot read the result early. Written only by cast_vote/retract_vote.';

alter table public.blind_tallies enable row level security;

-- Readable exactly when the result is. No insert, update or delete
-- policy exists, so the only writers are the SECURITY DEFINER functions
-- below - a client cannot forge a tally.
drop policy if exists blind_tallies_select on public.blind_tallies;
create policy blind_tallies_select on public.blind_tallies
  for select using (public.can_see_vote_results(request_id));

-- ---------------------------------------------------------------------
-- Publish the tally onto the request when it closes.
--
-- This is an AFTER trigger that issues its own UPDATE rather than a
-- BEFORE trigger setting NEW directly, because tg_requests_guard_protected
-- is also a BEFORE UPDATE trigger and would revert the columns. Same-
-- timing triggers fire in alphabetical order, which is too fragile a
-- thing to depend on. The inner UPDATE re-enters this trigger once, but
-- by then the status is no longer changing, so it stops.
-- ---------------------------------------------------------------------
create or replace function public.tg_publish_blind_tally()
returns trigger
language plpgsql
security definer
set search_path = public, pg_temp
as $$
declare
  t record;
begin
  if old.status = 'open' and new.status <> 'open' and coalesce(new.blind_voting, false) then
    select bt.buy_votes, bt.wait_votes
      into t
    from public.blind_tallies bt
    where bt.request_id = new.id;

    if found then
      perform set_config('waitwallet.tally_write', 'on', true);
      update public.purchase_requests pr
         set buy_votes = t.buy_votes, wait_votes = t.wait_votes
       where pr.id = new.id;
      perform set_config('waitwallet.tally_write', 'off', true);
    end if;
  end if;

  return null;
end;
$$;

drop trigger if exists requests_publish_blind_tally on public.purchase_requests;
create trigger requests_publish_blind_tally
  after update of status on public.purchase_requests
  for each row execute function public.tg_publish_blind_tally();

-- ---------------------------------------------------------------------
-- cast_vote · unchanged rules, but a blind tally goes to blind_tallies.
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
  select pr.id, pr.author_id, pr.status, pr.closes_at, pr.blind_voting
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

  if coalesce(v_req.blind_voting, false) then
    -- The public columns stay at zero until the request closes.
    insert into public.blind_tallies (request_id, buy_votes, wait_votes, updated_at)
    values (p_request_id, v_buy, v_wait, timezone('utc', now()))
    on conflict (request_id) do update
      set buy_votes  = excluded.buy_votes,
          wait_votes = excluded.wait_votes,
          updated_at = excluded.updated_at;
  else
    perform set_config('waitwallet.tally_write', 'on', true);
    update public.purchase_requests pr
       set buy_votes = v_buy, wait_votes = v_wait
     where pr.id = p_request_id;
    perform set_config('waitwallet.tally_write', 'off', true);
  end if;

  -- The caller has just voted, so they are entitled to the numbers
  -- whether the request is blind or not.
  return query
    select p_request_id, v_buy, v_wait, v_buy + v_wait, p_choice,
           (v_previous is not null and v_previous is distinct from p_choice);
end;
$$;

-- ---------------------------------------------------------------------
-- retract_vote · same treatment.
--
-- Note that it returns the tally to someone who no longer has a vote on
-- a blind request. That is deliberate: they have seen it already, and
-- pretending otherwise would only make the interface flicker.
-- ---------------------------------------------------------------------
create or replace function public.retract_vote(p_request_id uuid)
returns table (buy_votes integer, wait_votes integer, total_votes integer)
language plpgsql
security definer
set search_path = public, pg_temp
as $$
#variable_conflict use_column
declare
  v_user  uuid := auth.uid();
  v_buy   integer;
  v_wait  integer;
  v_open  boolean;
  v_blind boolean;
begin
  if v_user is null then
    raise exception 'authentication required' using errcode = '42501';
  end if;

  select (pr.status = 'open' and pr.closes_at > timezone('utc', now())),
         coalesce(pr.blind_voting, false)
    into v_open, v_blind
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

  if v_blind then
    insert into public.blind_tallies (request_id, buy_votes, wait_votes, updated_at)
    values (p_request_id, v_buy, v_wait, timezone('utc', now()))
    on conflict (request_id) do update
      set buy_votes  = excluded.buy_votes,
          wait_votes = excluded.wait_votes,
          updated_at = excluded.updated_at;
  else
    perform set_config('waitwallet.tally_write', 'on', true);
    update public.purchase_requests pr
       set buy_votes = v_buy, wait_votes = v_wait
     where pr.id = p_request_id;
    perform set_config('waitwallet.tally_write', 'off', true);
  end if;

  return query select v_buy, v_wait, v_buy + v_wait;
end;
$$;

-- ---------------------------------------------------------------------
-- Move any tally that is already sitting in the open on a blind request.
-- Without this, requests created before this migration keep leaking.
-- ---------------------------------------------------------------------
do $$
begin
  insert into public.blind_tallies (request_id, buy_votes, wait_votes)
  select pr.id, pr.buy_votes, pr.wait_votes
  from public.purchase_requests pr
  where pr.blind_voting
    and pr.status = 'open'
    and (pr.buy_votes > 0 or pr.wait_votes > 0)
  on conflict (request_id) do update
    set buy_votes  = excluded.buy_votes,
        wait_votes = excluded.wait_votes;

  perform set_config('waitwallet.tally_write', 'on', true);
  update public.purchase_requests pr
     set buy_votes = 0, wait_votes = 0
   where pr.blind_voting and pr.status = 'open';
  perform set_config('waitwallet.tally_write', 'off', true);
end;
$$;

grant select on public.blind_tallies to authenticated, anon;
