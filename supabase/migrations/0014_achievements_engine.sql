-- =====================================================================
-- WaitWallet · 0014 · Achievement evaluation
-- =====================================================================
-- Achievements are awarded SERVER-SIDE. public.user_achievements has no
-- INSERT policy, so a client cannot grant itself a badge; the only way
-- a row appears is through this definer function, which recomputes
-- every metric from the underlying tables.

-- ---------------------------------------------------------------------
-- Current metric values for one user. Also used by the profile screen
-- to show progress toward a badge that is not unlocked yet.
-- ---------------------------------------------------------------------
create or replace function public.achievement_metrics(p_user uuid default auth.uid())
returns jsonb
language plpgsql
stable
security definer
set search_path = public, pg_temp
as $$
declare
  v jsonb;
begin
  if p_user is null then
    return '{}'::jsonb;
  end if;

  select jsonb_build_object(
    'requests_created',
      (select count(*) from public.purchase_requests pr where pr.author_id = p_user),
    'votes_cast',
      (select count(*) from public.votes vo where vo.voter_id = p_user),
    'decisions_not_purchased',
      (select count(*) from public.purchase_requests pr
        where pr.author_id = p_user and pr.decision = 'not_purchased'),
    'decisions_purchased',
      (select count(*) from public.purchase_requests pr
        where pr.author_id = p_user and pr.decision = 'purchased'),
    'comments_written',
      (select count(*) from public.comments c where c.author_id = p_user),
    'comment_likes_received',
      (select coalesce(sum(c.likes_count), 0) from public.comments c where c.author_id = p_user),
    'groups_created',
      (select count(*) from public.groups g where g.owner_id = p_user),
    'games_played',
      (select count(*) from public.game_scores gs where gs.user_id = p_user),
    'best_game_score',
      (select coalesce(max(gs.score), 0) from public.game_scores gs where gs.user_id = p_user),
    'followers',
      (select coalesce(p.followers_count, 0) from public.profiles p where p.id = p_user)
  ) into v;

  return coalesce(v, '{}'::jsonb);
end;
$$;

revoke all on function public.achievement_metrics(uuid) from public;
grant execute on function public.achievement_metrics(uuid) to authenticated;

-- ---------------------------------------------------------------------
-- Award everything the caller has earned but does not yet hold.
--
-- Idempotent: already-held achievements are skipped by the ON CONFLICT,
-- so the client can call this after any action without bookkeeping.
-- Returns the achievements newly unlocked by THIS call, so the UI can
-- celebrate only the new ones.
-- ---------------------------------------------------------------------
create or replace function public.evaluate_achievements()
returns setof public.achievements
language plpgsql
security definer
set search_path = public, pg_temp
as $$
declare
  v_user    uuid := auth.uid();
  v_metrics jsonb;
  v_row     public.achievements;
  v_metric  text;
  v_needed  numeric;
  v_actual  numeric;
begin
  if v_user is null then
    raise exception 'authentication required' using errcode = '42501';
  end if;

  v_metrics := public.achievement_metrics(v_user);

  for v_row in
    select * from public.achievements a
    where a.is_active
      and not exists (
        select 1 from public.user_achievements ua
        where ua.user_id = v_user and ua.achievement_id = a.id
      )
  loop
    v_metric := v_row.rule ->> 'metric';
    -- A rule we do not know how to evaluate (for example a login
    -- streak, which nothing records yet) is simply skipped rather
    -- than silently granted.
    if v_metric is null or not (v_metrics ? v_metric) then
      continue;
    end if;

    v_needed := nullif(v_row.rule ->> 'gte', '')::numeric;
    if v_needed is null then
      continue;
    end if;

    v_actual := (v_metrics ->> v_metric)::numeric;

    if v_actual >= v_needed then
      insert into public.user_achievements (user_id, achievement_id, progress)
      values (v_user, v_row.id, v_actual::integer)
      on conflict (user_id, achievement_id) do nothing;

      -- Only report it if this call is what inserted it.
      if found then
        return next v_row;
      end if;
    end if;
  end loop;

  return;
end;
$$;

revoke all on function public.evaluate_achievements() from public;
grant execute on function public.evaluate_achievements() to authenticated;

comment on function public.evaluate_achievements is
  'Awards any achievements the caller has earned. Safe to call repeatedly; returns only what was newly unlocked.';
