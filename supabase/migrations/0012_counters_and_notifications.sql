-- =====================================================================
-- WaitWallet · 0012 · Denormalised counters and notification fan-out
-- =====================================================================
-- Counters are maintained by triggers rather than computed on read, so
-- the feed stays a single indexed scan. Every decrement uses greatest()
-- so a counter can never go negative even if rows are removed directly.

-- Respect the recipient's notification preferences, and never notify a
-- user about their own action.
create or replace function public.notify_user(
  p_user_id uuid,
  p_actor_id uuid,
  p_type public.notification_type,
  p_title text,
  p_body text,
  p_payload jsonb default '{}'::jsonb,
  p_request_id uuid default null,
  p_comment_id uuid default null,
  p_group_id uuid default null
)
returns void
language plpgsql
security definer
set search_path = public, pg_temp
as $$
declare
  v_allowed boolean;
begin
  if p_user_id is null or p_user_id = p_actor_id then
    return;
  end if;

  -- Blocked in either direction: stay silent.
  if p_actor_id is not null and public.is_blocked_between(p_user_id, p_actor_id) then
    return;
  end if;

  select case p_type
           when 'vote'         then np.on_vote
           when 'comment'      then np.on_comment
           when 'reply'        then np.on_reply
           when 'comment_like' then np.on_comment_like
           when 'follow'       then np.on_follow
           when 'group_invite' then np.on_group_invite
           when 'group_update' then np.on_group_update
           when 'voting_closed' then np.on_voting_closed
           when 'achievement'  then np.on_achievement
           else true
         end
    into v_allowed
  from public.notification_preferences np
  where np.user_id = p_user_id;

  -- No preferences row yet: default to notifying.
  if coalesce(v_allowed, true) then
    insert into public.notifications (
      user_id, actor_id, type, title, body, payload, request_id, comment_id, group_id
    )
    values (
      p_user_id, p_actor_id, p_type, p_title, p_body,
      coalesce(p_payload, '{}'::jsonb), p_request_id, p_comment_id, p_group_id
    );
  end if;
end;
$$;


-- ---------------------------------------------------------------------
-- Votes -> author notification + profiles.votes_count
-- ---------------------------------------------------------------------
create or replace function public.tg_votes_after_change()
returns trigger
language plpgsql
security definer
set search_path = public, pg_temp
as $$
declare
  v_author uuid;
  v_title  text;
begin
  if tg_op = 'INSERT' then
    update public.profiles p
       set votes_count = p.votes_count + 1
     where p.id = new.voter_id;

    select pr.author_id, pr.title into v_author, v_title
    from public.purchase_requests pr where pr.id = new.request_id;

    perform public.notify_user(
      v_author, new.voter_id, 'vote',
      case when new.choice = 'buy' then 'Someone said BUY' else 'Someone said WAIT' end,
      v_title,
      jsonb_build_object('screen', 'request', 'id', new.request_id),
      new.request_id
    );

  elsif tg_op = 'DELETE' then
    update public.profiles p
       set votes_count = greatest(p.votes_count - 1, 0)
     where p.id = old.voter_id;
  end if;

  return null;
end;
$$;

drop trigger if exists votes_after_change on public.votes;
create trigger votes_after_change
  after insert or delete on public.votes
  for each row execute function public.tg_votes_after_change();


-- ---------------------------------------------------------------------
-- Purchase requests -> profiles.requests_count
-- ---------------------------------------------------------------------
create or replace function public.tg_requests_count()
returns trigger
language plpgsql
security definer
set search_path = public, pg_temp
as $$
begin
  if tg_op = 'INSERT' then
    update public.profiles p set requests_count = p.requests_count + 1 where p.id = new.author_id;
  elsif tg_op = 'DELETE' then
    update public.profiles p
       set requests_count = greatest(p.requests_count - 1, 0)
     where p.id = old.author_id;
  end if;
  return null;
end;
$$;

drop trigger if exists requests_count_trg on public.purchase_requests;
create trigger requests_count_trg
  after insert or delete on public.purchase_requests
  for each row execute function public.tg_requests_count();


-- ---------------------------------------------------------------------
-- Comments -> request.comments_count, parent.replies_count, notifications
-- ---------------------------------------------------------------------
create or replace function public.tg_comments_after_change()
returns trigger
language plpgsql
security definer
set search_path = public, pg_temp
as $$
declare
  v_author       uuid;
  v_title        text;
  v_parent_author uuid;
begin
  if tg_op = 'INSERT' then
    perform set_config('waitwallet.tally_write', 'on', true);
    update public.purchase_requests pr
       set comments_count = pr.comments_count + 1
     where pr.id = new.request_id;
    perform set_config('waitwallet.tally_write', 'off', true);

    if new.parent_id is not null then
      update public.comments c
         set replies_count = c.replies_count + 1
       where c.id = new.parent_id;

      select c.author_id into v_parent_author
      from public.comments c where c.id = new.parent_id;

      perform public.notify_user(
        v_parent_author, new.author_id, 'reply',
        'New reply to your comment',
        left(new.body, 140),
        jsonb_build_object('screen', 'comments', 'id', new.request_id),
        new.request_id, new.id
      );
    end if;

    select pr.author_id, pr.title into v_author, v_title
    from public.purchase_requests pr where pr.id = new.request_id;

    -- Don't double-notify when the request author is also the parent author.
    if v_author is distinct from v_parent_author then
      perform public.notify_user(
        v_author, new.author_id, 'comment',
        'New comment on your request',
        v_title,
        jsonb_build_object('screen', 'comments', 'id', new.request_id),
        new.request_id, new.id
      );
    end if;

  elsif tg_op = 'DELETE' then
    perform set_config('waitwallet.tally_write', 'on', true);
    update public.purchase_requests pr
       set comments_count = greatest(pr.comments_count - 1, 0)
     where pr.id = old.request_id;
    perform set_config('waitwallet.tally_write', 'off', true);

    if old.parent_id is not null then
      update public.comments c
         set replies_count = greatest(c.replies_count - 1, 0)
       where c.id = old.parent_id;
    end if;
  end if;

  return null;
end;
$$;

drop trigger if exists comments_after_change on public.comments;
create trigger comments_after_change
  after insert or delete on public.comments
  for each row execute function public.tg_comments_after_change();


-- ---------------------------------------------------------------------
-- Comment likes -> comments.likes_count + notification
-- ---------------------------------------------------------------------
create or replace function public.tg_comment_likes_after_change()
returns trigger
language plpgsql
security definer
set search_path = public, pg_temp
as $$
declare
  v_author uuid;
  v_request uuid;
  v_body   text;
begin
  if tg_op = 'INSERT' then
    update public.comments c
       set likes_count = c.likes_count + 1
     where c.id = new.comment_id
    returning c.author_id, c.request_id, c.body into v_author, v_request, v_body;

    perform public.notify_user(
      v_author, new.user_id, 'comment_like',
      'Someone liked your comment',
      left(coalesce(v_body, ''), 140),
      jsonb_build_object('screen', 'comments', 'id', v_request),
      v_request, new.comment_id
    );

  elsif tg_op = 'DELETE' then
    update public.comments c
       set likes_count = greatest(c.likes_count - 1, 0)
     where c.id = old.comment_id;
  end if;

  return null;
end;
$$;

drop trigger if exists comment_likes_after_change on public.comment_likes;
create trigger comment_likes_after_change
  after insert or delete on public.comment_likes
  for each row execute function public.tg_comment_likes_after_change();


-- ---------------------------------------------------------------------
-- Saves -> purchase_requests.saves_count
-- ---------------------------------------------------------------------
create or replace function public.tg_saved_requests_count()
returns trigger
language plpgsql
security definer
set search_path = public, pg_temp
as $$
begin
  perform set_config('waitwallet.tally_write', 'on', true);
  if tg_op = 'INSERT' then
    update public.purchase_requests pr
       set saves_count = pr.saves_count + 1 where pr.id = new.request_id;
  elsif tg_op = 'DELETE' then
    update public.purchase_requests pr
       set saves_count = greatest(pr.saves_count - 1, 0) where pr.id = old.request_id;
  end if;
  perform set_config('waitwallet.tally_write', 'off', true);
  return null;
end;
$$;

drop trigger if exists saved_requests_count_trg on public.saved_requests;
create trigger saved_requests_count_trg
  after insert or delete on public.saved_requests
  for each row execute function public.tg_saved_requests_count();


-- ---------------------------------------------------------------------
-- Follows -> both counters + notification
-- ---------------------------------------------------------------------
create or replace function public.tg_follows_after_change()
returns trigger
language plpgsql
security definer
set search_path = public, pg_temp
as $$
declare
  v_name text;
begin
  if tg_op = 'INSERT' then
    update public.profiles p set following_count = p.following_count + 1 where p.id = new.follower_id;
    update public.profiles p set followers_count = p.followers_count + 1 where p.id = new.followee_id;

    select coalesce(p.display_name, p.username::text) into v_name
    from public.profiles p where p.id = new.follower_id;

    perform public.notify_user(
      new.followee_id, new.follower_id, 'follow',
      'You have a new follower',
      coalesce(v_name, 'Someone') || ' started following you.',
      jsonb_build_object('screen', 'profile', 'id', new.follower_id)
    );

  elsif tg_op = 'DELETE' then
    update public.profiles p
       set following_count = greatest(p.following_count - 1, 0) where p.id = old.follower_id;
    update public.profiles p
       set followers_count = greatest(p.followers_count - 1, 0) where p.id = old.followee_id;
  end if;

  return null;
end;
$$;

drop trigger if exists follows_after_change on public.follows;
create trigger follows_after_change
  after insert or delete on public.follows
  for each row execute function public.tg_follows_after_change();


-- ---------------------------------------------------------------------
-- Achievement unlocks -> notification
-- ---------------------------------------------------------------------
create or replace function public.tg_user_achievements_notify()
returns trigger
language plpgsql
security definer
set search_path = public, pg_temp
as $$
declare
  v_name  text;
  v_emoji text;
begin
  select a.name, a.emoji into v_name, v_emoji
  from public.achievements a where a.id = new.achievement_id;

  perform public.notify_user(
    new.user_id, null, 'achievement',
    'Achievement unlocked',
    coalesce(v_emoji || ' ', '') || coalesce(v_name, 'New achievement'),
    jsonb_build_object('screen', 'achievements')
  );
  return null;
end;
$$;

drop trigger if exists user_achievements_notify on public.user_achievements;
create trigger user_achievements_notify
  after insert on public.user_achievements
  for each row execute function public.tg_user_achievements_notify();
