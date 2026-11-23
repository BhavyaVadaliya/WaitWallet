-- =====================================================================
-- WaitWallet · 0021 · Upvotes on suggested alternatives
-- =====================================================================
-- public.purchase_alternatives shipped with an `upvotes integer` column
-- and no way to use it:
--
--   * nothing recorded WHO upvoted, so one person could upvote the same
--     suggestion repeatedly just by tapping again;
--   * the UPDATE policy only lets the suggester or an admin write the
--     row, so an ordinary reader could not increment it anyway.
--
-- So the column was simultaneously unusable and untrustworthy. This
-- gives it the same shape as comment_likes, which already works: a join
-- table whose primary key makes a duplicate physically impossible, and
-- a trigger that keeps the counter exact.

create table if not exists public.alternative_upvotes (
  alternative_id uuid not null
    references public.purchase_alternatives (id) on delete cascade,
  user_id        uuid not null references public.profiles (id) on delete cascade,
  created_at     timestamptz not null default timezone('utc', now()),
  primary key (alternative_id, user_id)
);

comment on table public.alternative_upvotes is
  'One row per person per suggestion. The composite primary key is what prevents double-upvoting; purchase_alternatives.upvotes is derived from this.';

create index if not exists alternative_upvotes_user_idx
  on public.alternative_upvotes (user_id, created_at desc);

alter table public.alternative_upvotes enable row level security;

-- Visible to anyone who can see the request the suggestion belongs to.
drop policy if exists alternative_upvotes_select on public.alternative_upvotes;
create policy alternative_upvotes_select on public.alternative_upvotes
  for select using (
    exists (
      select 1
      from public.purchase_alternatives pa
      where pa.id = alternative_id and public.can_view_request(pa.request_id)
    )
  );

drop policy if exists alternative_upvotes_insert on public.alternative_upvotes;
create policy alternative_upvotes_insert on public.alternative_upvotes
  for insert with check (
    user_id = auth.uid()
    and exists (
      select 1
      from public.purchase_alternatives pa
      where pa.id = alternative_id
        and pa.moderation = 'visible'
        and public.can_view_request(pa.request_id)
    )
  );

drop policy if exists alternative_upvotes_delete on public.alternative_upvotes;
create policy alternative_upvotes_delete on public.alternative_upvotes
  for delete using (user_id = auth.uid());

-- ---------------------------------------------------------------------
-- Keep the counter exact.
-- ---------------------------------------------------------------------
create or replace function public.tg_alternative_upvotes_count()
returns trigger
language plpgsql
security definer
set search_path = public, pg_temp
as $$
begin
  if tg_op = 'INSERT' then
    update public.purchase_alternatives pa
       set upvotes = pa.upvotes + 1
     where pa.id = new.alternative_id;
  elsif tg_op = 'DELETE' then
    update public.purchase_alternatives pa
       set upvotes = greatest(pa.upvotes - 1, 0)
     where pa.id = old.alternative_id;
  end if;
  return null;
end;
$$;

drop trigger if exists alternative_upvotes_count on public.alternative_upvotes;
create trigger alternative_upvotes_count
  after insert or delete on public.alternative_upvotes
  for each row execute function public.tg_alternative_upvotes_count();

-- ---------------------------------------------------------------------
-- `upvotes` is derived, so nobody may write it by hand - including the
-- suggester, whose UPDATE policy would otherwise allow it.
-- ---------------------------------------------------------------------
create or replace function public.tg_alternatives_guard_protected()
returns trigger
language plpgsql
as $$
begin
  if public.is_privileged_connection() then
    return new;
  end if;

  new.upvotes      := old.upvotes;
  new.request_id   := old.request_id;
  new.suggested_by := old.suggested_by;

  if not public.is_admin(auth.uid()) then
    new.moderation := old.moderation;
  end if;

  return new;
end;
$$;

drop trigger if exists alternatives_guard_protected on public.purchase_alternatives;
create trigger alternatives_guard_protected
  before update on public.purchase_alternatives
  for each row execute function public.tg_alternatives_guard_protected();
