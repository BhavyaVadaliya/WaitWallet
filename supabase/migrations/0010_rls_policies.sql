-- =====================================================================
-- WaitWallet · 0010 · Row Level Security
-- =====================================================================
-- RLS is enabled on every table in `public`. Where a table has no write
-- policy for `authenticated`, that is deliberate: those writes are only
-- reachable through the SECURITY DEFINER functions in 0011, which do
-- their own authorisation. A missing policy is a closed door, not an
-- oversight.

alter table public.profiles               enable row level security;
alter table public.user_roles             enable row level security;
alter table public.user_preferences       enable row level security;
alter table public.categories             enable row level security;
alter table public.purchase_requests      enable row level security;
alter table public.purchase_images        enable row level security;
alter table public.purchase_alternatives  enable row level security;
alter table public.votes                  enable row level security;
alter table public.comments               enable row level security;
alter table public.comment_likes          enable row level security;
alter table public.saved_requests         enable row level security;
alter table public.follows                enable row level security;
alter table public.blocks                 enable row level security;
alter table public.groups                 enable row level security;
alter table public.group_members          enable row level security;
alter table public.group_invitations      enable row level security;
alter table public.notifications          enable row level security;
alter table public.notification_preferences enable row level security;
alter table public.user_devices           enable row level security;
alter table public.price_games            enable row level security;
alter table public.game_scores            enable row level security;
alter table public.achievements           enable row level security;
alter table public.user_achievements      enable row level security;
alter table public.reports                enable row level security;
alter table public.moderation_actions     enable row level security;
alter table public.app_settings           enable row level security;
alter table public.audit_logs             enable row level security;

-- Force RLS for the table owner too, so a definer function that forgets
-- to be explicit cannot silently read everything.
alter table public.audit_logs             force row level security;


-- =====================================================================
-- profiles
-- =====================================================================
drop policy if exists profiles_select on public.profiles;
create policy profiles_select on public.profiles
  for select using (public.can_view_profile(id));

drop policy if exists profiles_insert_self on public.profiles;
create policy profiles_insert_self on public.profiles
  for insert with check (id = auth.uid());

drop policy if exists profiles_update_self on public.profiles;
create policy profiles_update_self on public.profiles
  for update using (id = auth.uid()) with check (id = auth.uid());

drop policy if exists profiles_update_staff on public.profiles;
create policy profiles_update_staff on public.profiles
  for update using (public.is_admin()) with check (public.is_admin());

drop policy if exists profiles_delete_self on public.profiles;
create policy profiles_delete_self on public.profiles
  for delete using (id = auth.uid() or public.is_super_admin());

-- A user may edit their own profile, but not the fields that describe
-- their standing in the community. Enforced here rather than by column
-- grants so the rule is visible alongside the data.
create or replace function public.tg_profiles_guard_protected()
returns trigger
language plpgsql
security definer
set search_path = public, pg_temp
as $$
begin
  if public.is_admin(auth.uid()) then
    return new;
  end if;

  new.moderation      := old.moderation;
  new.is_suspended    := old.is_suspended;
  new.suspended_until := old.suspended_until;
  new.reputation      := old.reputation;
  new.followers_count := old.followers_count;
  new.following_count := old.following_count;
  new.requests_count  := old.requests_count;
  new.votes_count     := old.votes_count;
  return new;
end;
$$;

drop trigger if exists profiles_guard_protected on public.profiles;
create trigger profiles_guard_protected
  before update on public.profiles
  for each row execute function public.tg_profiles_guard_protected();


-- =====================================================================
-- user_roles · READ-ONLY to clients. There is no INSERT/UPDATE/DELETE
-- policy, so the only way to change a role is grant_role() / revoke_role(),
-- which require an existing super_admin. A user therefore cannot promote
-- themselves even with a valid session and full knowledge of the schema.
-- =====================================================================
drop policy if exists user_roles_select on public.user_roles;
create policy user_roles_select on public.user_roles
  for select using (user_id = auth.uid() or public.is_admin());


-- =====================================================================
-- user_preferences
-- =====================================================================
drop policy if exists user_preferences_all_self on public.user_preferences;
create policy user_preferences_all_self on public.user_preferences
  for all using (user_id = auth.uid()) with check (user_id = auth.uid());


-- =====================================================================
-- categories
-- =====================================================================
drop policy if exists categories_select on public.categories;
create policy categories_select on public.categories
  for select using (is_active or public.is_admin());

drop policy if exists categories_write_admin on public.categories;
create policy categories_write_admin on public.categories
  for all using (public.is_admin()) with check (public.is_admin());


-- =====================================================================
-- purchase_requests
-- =====================================================================
drop policy if exists purchase_requests_select on public.purchase_requests;
create policy purchase_requests_select on public.purchase_requests
  for select using (public.can_view_request(id));

drop policy if exists purchase_requests_insert on public.purchase_requests;
create policy purchase_requests_insert on public.purchase_requests
  for insert with check (
    author_id = auth.uid()
    and (visibility <> 'group' or public.is_group_member(group_id))
  );

drop policy if exists purchase_requests_update_author on public.purchase_requests;
create policy purchase_requests_update_author on public.purchase_requests
  for update using (author_id = auth.uid()) with check (author_id = auth.uid());

drop policy if exists purchase_requests_update_staff on public.purchase_requests;
create policy purchase_requests_update_staff on public.purchase_requests
  for update using (public.is_admin()) with check (public.is_admin());

drop policy if exists purchase_requests_delete on public.purchase_requests;
create policy purchase_requests_delete on public.purchase_requests
  for delete using (author_id = auth.uid() or public.is_admin());

-- Tallies and moderation state are derived data. An author editing their
-- own post must not be able to write a vote count.
create or replace function public.tg_requests_guard_protected()
returns trigger
language plpgsql
security definer
set search_path = public, pg_temp
as $$
begin
  -- public.cast_vote() sets this flag while it legitimately moves tallies.
  if coalesce(current_setting('waitwallet.tally_write', true), '') = 'on' then
    return new;
  end if;

  new.buy_votes      := old.buy_votes;
  new.wait_votes     := old.wait_votes;
  new.comments_count := old.comments_count;
  new.saves_count    := old.saves_count;

  if not public.is_admin(auth.uid()) then
    new.moderation := old.moderation;
    new.author_id  := old.author_id;
  end if;

  return new;
end;
$$;

drop trigger if exists requests_guard_protected on public.purchase_requests;
create trigger requests_guard_protected
  before update on public.purchase_requests
  for each row execute function public.tg_requests_guard_protected();


-- =====================================================================
-- purchase_images / purchase_alternatives
-- =====================================================================
drop policy if exists purchase_images_select on public.purchase_images;
create policy purchase_images_select on public.purchase_images
  for select using (public.can_view_request(request_id));

drop policy if exists purchase_images_write_owner on public.purchase_images;
create policy purchase_images_write_owner on public.purchase_images
  for all
  using (exists (
    select 1 from public.purchase_requests pr
    where pr.id = request_id and (pr.author_id = auth.uid() or public.is_admin())
  ))
  with check (exists (
    select 1 from public.purchase_requests pr
    where pr.id = request_id and pr.author_id = auth.uid()
  ));

drop policy if exists purchase_alternatives_select on public.purchase_alternatives;
create policy purchase_alternatives_select on public.purchase_alternatives
  for select using (
    public.can_view_request(request_id)
    and (moderation = 'visible' or suggested_by = auth.uid() or public.is_admin())
  );

drop policy if exists purchase_alternatives_insert on public.purchase_alternatives;
create policy purchase_alternatives_insert on public.purchase_alternatives
  for insert with check (
    suggested_by = auth.uid() and public.can_view_request(request_id)
  );

drop policy if exists purchase_alternatives_update on public.purchase_alternatives;
create policy purchase_alternatives_update on public.purchase_alternatives
  for update using (suggested_by = auth.uid() or public.is_admin())
  with check (suggested_by = auth.uid() or public.is_admin());

drop policy if exists purchase_alternatives_delete on public.purchase_alternatives;
create policy purchase_alternatives_delete on public.purchase_alternatives
  for delete using (
    suggested_by = auth.uid()
    or public.is_admin()
    or exists (
      select 1 from public.purchase_requests pr
      where pr.id = request_id and pr.author_id = auth.uid()
    )
  );


-- =====================================================================
-- votes
--
-- SELECT only. Writes go exclusively through public.cast_vote() and
-- public.retract_vote(), which enforce: no self-voting, request still
-- open, viewer actually allowed to see the request, and atomic tally
-- updates. Granting a direct INSERT policy here would let a client vote
-- on a closed request or on their own post.
-- =====================================================================
drop policy if exists votes_select on public.votes;
create policy votes_select on public.votes
  for select using (voter_id = auth.uid() or public.can_view_request(request_id));


-- =====================================================================
-- comments
-- =====================================================================
drop policy if exists comments_select on public.comments;
create policy comments_select on public.comments
  for select using (
    public.can_view_request(request_id)
    and (moderation = 'visible' or author_id = auth.uid() or public.is_admin())
  );

drop policy if exists comments_insert on public.comments;
create policy comments_insert on public.comments
  for insert with check (
    author_id = auth.uid()
    and public.can_view_request(request_id)
    and exists (
      select 1 from public.purchase_requests pr
      where pr.id = request_id and pr.moderation = 'visible'
    )
  );

drop policy if exists comments_update_author on public.comments;
create policy comments_update_author on public.comments
  for update using (author_id = auth.uid()) with check (author_id = auth.uid());

drop policy if exists comments_update_staff on public.comments;
create policy comments_update_staff on public.comments
  for update using (public.is_admin()) with check (public.is_admin());

drop policy if exists comments_delete on public.comments;
create policy comments_delete on public.comments
  for delete using (
    author_id = auth.uid()
    or public.is_admin()
    or exists (
      select 1 from public.purchase_requests pr
      where pr.id = request_id and pr.author_id = auth.uid()
    )
  );

create or replace function public.tg_comments_guard_protected()
returns trigger
language plpgsql
security definer
set search_path = public, pg_temp
as $$
begin
  new.likes_count   := old.likes_count;
  new.replies_count := old.replies_count;
  new.request_id    := old.request_id;

  if not public.is_admin(auth.uid()) then
    new.moderation := old.moderation;
    new.author_id  := old.author_id;
  end if;

  if new.body is distinct from old.body then
    new.edited_at := timezone('utc', now());
  end if;

  return new;
end;
$$;

drop trigger if exists comments_guard_protected on public.comments;
create trigger comments_guard_protected
  before update on public.comments
  for each row execute function public.tg_comments_guard_protected();


-- =====================================================================
-- comment_likes
-- =====================================================================
drop policy if exists comment_likes_select on public.comment_likes;
create policy comment_likes_select on public.comment_likes
  for select using (
    exists (
      select 1 from public.comments c
      where c.id = comment_id and public.can_view_request(c.request_id)
    )
  );

drop policy if exists comment_likes_insert on public.comment_likes;
create policy comment_likes_insert on public.comment_likes
  for insert with check (
    user_id = auth.uid()
    and exists (
      select 1 from public.comments c
      where c.id = comment_id
        and c.moderation = 'visible'
        and public.can_view_request(c.request_id)
    )
  );

drop policy if exists comment_likes_delete on public.comment_likes;
create policy comment_likes_delete on public.comment_likes
  for delete using (user_id = auth.uid());


-- =====================================================================
-- saved_requests (wishlist) · strictly private to the owner
-- =====================================================================
drop policy if exists saved_requests_all_self on public.saved_requests;
create policy saved_requests_all_self on public.saved_requests
  for all using (user_id = auth.uid()) with check (user_id = auth.uid());


-- =====================================================================
-- follows
-- =====================================================================
drop policy if exists follows_select on public.follows;
create policy follows_select on public.follows
  for select using (
    follower_id = auth.uid()
    or followee_id = auth.uid()
    or public.can_view_profile(followee_id)
  );

drop policy if exists follows_insert on public.follows;
create policy follows_insert on public.follows
  for insert with check (
    follower_id = auth.uid()
    and not public.is_blocked_between(follower_id, followee_id)
    and public.can_view_profile(followee_id)
  );

drop policy if exists follows_delete on public.follows;
create policy follows_delete on public.follows
  for delete using (follower_id = auth.uid() or followee_id = auth.uid());


-- =====================================================================
-- blocks · a user can only ever see and manage their own block list
-- =====================================================================
drop policy if exists blocks_all_self on public.blocks;
create policy blocks_all_self on public.blocks
  for all using (blocker_id = auth.uid()) with check (blocker_id = auth.uid());


-- =====================================================================
-- groups
-- =====================================================================
drop policy if exists groups_select on public.groups;
create policy groups_select on public.groups
  for select using (
    not is_private
    or public.is_group_member(id)
    or public.is_admin()
  );

drop policy if exists groups_insert on public.groups;
create policy groups_insert on public.groups
  for insert with check (owner_id = auth.uid());

drop policy if exists groups_update on public.groups;
create policy groups_update on public.groups
  for update using (public.is_group_manager(id) or public.is_admin())
  with check (public.is_group_manager(id) or public.is_admin());

drop policy if exists groups_delete on public.groups;
create policy groups_delete on public.groups
  for delete using (owner_id = auth.uid() or public.is_super_admin());


-- =====================================================================
-- group_members
--
-- No INSERT policy: joining happens through accept_group_invitation(),
-- which validates the invite token. This is what stops a user who learns
-- a private group's UUID from simply inserting themselves into it.
-- =====================================================================
drop policy if exists group_members_select on public.group_members;
create policy group_members_select on public.group_members
  for select using (public.is_group_member(group_id) or public.is_admin());

drop policy if exists group_members_update on public.group_members;
create policy group_members_update on public.group_members
  for update using (public.is_group_manager(group_id) or public.is_admin())
  with check (public.is_group_manager(group_id) or public.is_admin());

-- Leave a group yourself, or be removed by a manager.
drop policy if exists group_members_delete on public.group_members;
create policy group_members_delete on public.group_members
  for delete using (
    user_id = auth.uid()
    or public.is_group_manager(group_id)
    or public.is_admin()
  );

-- The owner row is structural: it may not be deleted or demoted while
-- the group exists. Ownership moves with transfer_group_ownership().
create or replace function public.tg_group_members_protect_owner()
returns trigger
language plpgsql
as $$
begin
  -- transfer_group_ownership() sets this flag for its own transaction.
  if coalesce(current_setting('waitwallet.owner_transfer', true), '') = 'on' then
    return case tg_op when 'DELETE' then old else new end;
  end if;

  if tg_op = 'DELETE' then
    if old.role = 'owner' then
      raise exception 'the group owner cannot leave; transfer ownership first'
        using errcode = 'check_violation';
    end if;
    return old;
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
  before update or delete on public.group_members
  for each row execute function public.tg_group_members_protect_owner();


-- =====================================================================
-- group_invitations
-- =====================================================================
drop policy if exists group_invitations_select on public.group_invitations;
create policy group_invitations_select on public.group_invitations
  for select using (
    inviter_id = auth.uid()
    or invitee_id = auth.uid()
    or public.is_group_manager(group_id)
    or public.is_admin()
  );

drop policy if exists group_invitations_insert on public.group_invitations;
create policy group_invitations_insert on public.group_invitations
  for insert with check (
    inviter_id = auth.uid() and public.can_invite_to_group(group_id)
  );

drop policy if exists group_invitations_update on public.group_invitations;
create policy group_invitations_update on public.group_invitations
  for update using (
    inviter_id = auth.uid() or invitee_id = auth.uid() or public.is_group_manager(group_id)
  )
  with check (
    inviter_id = auth.uid() or invitee_id = auth.uid() or public.is_group_manager(group_id)
  );

drop policy if exists group_invitations_delete on public.group_invitations;
create policy group_invitations_delete on public.group_invitations
  for delete using (inviter_id = auth.uid() or public.is_group_manager(group_id));


-- =====================================================================
-- notifications · readable and dismissible by the recipient only.
-- Rows are created by definer triggers, so there is no INSERT policy.
-- =====================================================================
drop policy if exists notifications_select on public.notifications;
create policy notifications_select on public.notifications
  for select using (user_id = auth.uid());

drop policy if exists notifications_update on public.notifications;
create policy notifications_update on public.notifications
  for update using (user_id = auth.uid()) with check (user_id = auth.uid());

drop policy if exists notifications_delete on public.notifications;
create policy notifications_delete on public.notifications
  for delete using (user_id = auth.uid());

drop policy if exists notification_preferences_all_self on public.notification_preferences;
create policy notification_preferences_all_self on public.notification_preferences
  for all using (user_id = auth.uid()) with check (user_id = auth.uid());

drop policy if exists user_devices_all_self on public.user_devices;
create policy user_devices_all_self on public.user_devices
  for all using (user_id = auth.uid()) with check (user_id = auth.uid());


-- =====================================================================
-- Games
--
-- price_games.actual_price is the answer key. It is readable because the
-- client needs it to show results after a round; scoring itself is still
-- recomputed server-side in submit_game_run() so a tampered client
-- cannot post an arbitrary score.
-- =====================================================================
drop policy if exists price_games_select on public.price_games;
create policy price_games_select on public.price_games
  for select using (is_active or public.is_admin());

drop policy if exists price_games_write_admin on public.price_games;
create policy price_games_write_admin on public.price_games
  for all using (public.is_admin()) with check (public.is_admin());

-- Leaderboard is public to signed-in users; rows are written by RPC only.
drop policy if exists game_scores_select on public.game_scores;
create policy game_scores_select on public.game_scores
  for select using (auth.uid() is not null);

drop policy if exists game_scores_delete_self on public.game_scores;
create policy game_scores_delete_self on public.game_scores
  for delete using (user_id = auth.uid() or public.is_admin());

drop policy if exists achievements_select on public.achievements;
create policy achievements_select on public.achievements
  for select using (is_active or public.is_admin());

drop policy if exists achievements_write_admin on public.achievements;
create policy achievements_write_admin on public.achievements
  for all using (public.is_admin()) with check (public.is_admin());

drop policy if exists user_achievements_select on public.user_achievements;
create policy user_achievements_select on public.user_achievements
  for select using (user_id = auth.uid() or public.can_view_profile(user_id));


-- =====================================================================
-- Moderation
-- =====================================================================
drop policy if exists reports_insert on public.reports;
create policy reports_insert on public.reports
  for insert with check (reporter_id = auth.uid());

drop policy if exists reports_select on public.reports;
create policy reports_select on public.reports
  for select using (reporter_id = auth.uid() or public.is_admin());

drop policy if exists reports_update_admin on public.reports;
create policy reports_update_admin on public.reports
  for update using (public.is_admin()) with check (public.is_admin());

drop policy if exists moderation_actions_select on public.moderation_actions;
create policy moderation_actions_select on public.moderation_actions
  for select using (public.is_admin());

drop policy if exists moderation_actions_insert on public.moderation_actions;
create policy moderation_actions_insert on public.moderation_actions
  for insert with check (public.is_admin() and moderator_id = auth.uid());


-- =====================================================================
-- app_settings · public flags are world-readable; everything else staff
-- =====================================================================
drop policy if exists app_settings_select on public.app_settings;
create policy app_settings_select on public.app_settings
  for select using (is_public or public.is_admin());

drop policy if exists app_settings_write on public.app_settings;
create policy app_settings_write on public.app_settings
  for all using (public.is_super_admin()) with check (public.is_super_admin());


-- =====================================================================
-- audit_logs · readable by staff, append-only, never mutable.
-- Note there is intentionally no UPDATE or DELETE policy at all.
-- =====================================================================
drop policy if exists audit_logs_select on public.audit_logs;
create policy audit_logs_select on public.audit_logs
  for select using (public.is_admin());
