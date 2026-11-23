-- =====================================================================
-- WaitWallet · 0004 · Votes, comments, likes, saves, follows, blocks
-- =====================================================================

-- ---------------------------------------------------------------------
-- votes
--
-- "One active vote per user per request" is a DATABASE guarantee, not an
-- application convention: the composite primary key makes a duplicate
-- physically impossible. Changing a vote is an UPDATE of the same row,
-- which is why the tallies can be kept exact with a simple delta trigger.
-- ---------------------------------------------------------------------
create table if not exists public.votes (
  request_id  uuid not null references public.purchase_requests (id) on delete cascade,
  voter_id    uuid not null references public.profiles (id) on delete cascade,
  choice      public.vote_choice not null,
  reason      text,
  created_at  timestamptz not null default timezone('utc', now()),
  updated_at  timestamptz not null default timezone('utc', now()),
  primary key (request_id, voter_id),
  constraint votes_reason_length check (reason is null or length(reason) <= 500)
);

comment on table public.votes is
  'Source of truth for voting. The (request_id, voter_id) primary key prevents duplicate votes at the storage layer; purchase_requests.buy_votes/wait_votes are derived.';

create index if not exists votes_voter_idx   on public.votes (voter_id, created_at desc);
create index if not exists votes_request_idx on public.votes (request_id, choice);

drop trigger if exists votes_set_updated_at on public.votes;
create trigger votes_set_updated_at
  before update on public.votes
  for each row execute function public.tg_set_updated_at();

-- ---------------------------------------------------------------------
-- comments · single-level replies (parent_id points at a top-level
-- comment; replies to replies are flattened onto the same thread)
-- ---------------------------------------------------------------------
create table if not exists public.comments (
  id          uuid primary key default extensions.gen_random_uuid(),
  request_id  uuid not null references public.purchase_requests (id) on delete cascade,
  author_id   uuid not null references public.profiles (id) on delete cascade,
  parent_id   uuid references public.comments (id) on delete cascade,
  body        text not null,
  likes_count integer not null default 0 check (likes_count   >= 0),
  replies_count integer not null default 0 check (replies_count >= 0),
  moderation  public.moderation_status not null default 'visible',
  edited_at   timestamptz,
  created_at  timestamptz not null default timezone('utc', now()),
  updated_at  timestamptz not null default timezone('utc', now()),
  constraint comments_body_length check (length(btrim(body)) between 1 and 2000),
  constraint comments_not_self_parent check (parent_id is null or parent_id <> id)
);

create index if not exists comments_request_idx
  on public.comments (request_id, created_at desc);
create index if not exists comments_thread_idx
  on public.comments (parent_id, created_at)
  where parent_id is not null;
create index if not exists comments_author_idx
  on public.comments (author_id, created_at desc);

drop trigger if exists comments_set_updated_at on public.comments;
create trigger comments_set_updated_at
  before update on public.comments
  for each row execute function public.tg_set_updated_at();

-- Enforce single-level threading: a reply's parent must itself be a root.
create or replace function public.tg_comments_enforce_depth()
returns trigger
language plpgsql
as $$
declare
  v_parent_parent uuid;
begin
  if new.parent_id is null then
    return new;
  end if;

  select c.parent_id into v_parent_parent
  from public.comments c
  where c.id = new.parent_id;

  if not found then
    raise exception 'parent comment % does not exist', new.parent_id
      using errcode = 'foreign_key_violation';
  end if;

  if v_parent_parent is not null then
    -- Re-point at the thread root instead of rejecting, so the UI can
    -- offer "reply" on every comment without creating deep trees.
    new.parent_id := v_parent_parent;
  end if;

  return new;
end;
$$;

drop trigger if exists comments_enforce_depth on public.comments;
create trigger comments_enforce_depth
  before insert or update of parent_id on public.comments
  for each row execute function public.tg_comments_enforce_depth();

-- ---------------------------------------------------------------------
-- comment_likes
-- ---------------------------------------------------------------------
create table if not exists public.comment_likes (
  comment_id uuid not null references public.comments (id) on delete cascade,
  user_id    uuid not null references public.profiles (id) on delete cascade,
  created_at timestamptz not null default timezone('utc', now()),
  primary key (comment_id, user_id)
);

create index if not exists comment_likes_user_idx on public.comment_likes (user_id, created_at desc);

-- ---------------------------------------------------------------------
-- saved_requests · the wishlist / bookmarks
-- ---------------------------------------------------------------------
create table if not exists public.saved_requests (
  user_id    uuid not null references public.profiles (id) on delete cascade,
  request_id uuid not null references public.purchase_requests (id) on delete cascade,
  note       text,
  created_at timestamptz not null default timezone('utc', now()),
  primary key (user_id, request_id),
  constraint saved_requests_note_length check (note is null or length(note) <= 500)
);

create index if not exists saved_requests_user_idx
  on public.saved_requests (user_id, created_at desc);

-- ---------------------------------------------------------------------
-- follows
-- ---------------------------------------------------------------------
create table if not exists public.follows (
  follower_id uuid not null references public.profiles (id) on delete cascade,
  followee_id uuid not null references public.profiles (id) on delete cascade,
  created_at  timestamptz not null default timezone('utc', now()),
  primary key (follower_id, followee_id),
  constraint follows_no_self check (follower_id <> followee_id)
);

create index if not exists follows_followee_idx on public.follows (followee_id, created_at desc);

-- ---------------------------------------------------------------------
-- blocks · blocking is mutual in effect: neither party sees the other
-- ---------------------------------------------------------------------
create table if not exists public.blocks (
  blocker_id uuid not null references public.profiles (id) on delete cascade,
  blocked_id uuid not null references public.profiles (id) on delete cascade,
  reason     text,
  created_at timestamptz not null default timezone('utc', now()),
  primary key (blocker_id, blocked_id),
  constraint blocks_no_self check (blocker_id <> blocked_id)
);

create index if not exists blocks_blocked_idx on public.blocks (blocked_id);

-- Blocking someone removes any follow relationship in both directions.
create or replace function public.tg_blocks_drop_follows()
returns trigger
language plpgsql
security definer
set search_path = public, pg_temp
as $$
begin
  delete from public.follows f
  where (f.follower_id = new.blocker_id and f.followee_id = new.blocked_id)
     or (f.follower_id = new.blocked_id and f.followee_id = new.blocker_id);
  return new;
end;
$$;

drop trigger if exists blocks_drop_follows on public.blocks;
create trigger blocks_drop_follows
  after insert on public.blocks
  for each row execute function public.tg_blocks_drop_follows();
