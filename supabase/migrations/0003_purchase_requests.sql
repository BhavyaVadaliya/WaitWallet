-- =====================================================================
-- WaitWallet · 0003 · Purchase requests, images and alternatives
-- =====================================================================

create table if not exists public.purchase_requests (
  id                uuid primary key default extensions.gen_random_uuid(),
  author_id         uuid not null references public.profiles (id) on delete cascade,
  title             text not null,
  description       text,
  -- Money is numeric, never float. 2 dp covers every ISO-4217 minor unit
  -- we accept input for; zero-decimal currencies simply store .00.
  price             numeric(14, 2) not null check (price >= 0 and price < 1e12),
  currency          char(3) not null
                      constraint purchase_requests_currency_shape
                      check (public.is_iso_currency(currency)),
  budget            numeric(14, 2) check (budget is null or (budget >= 0 and budget < 1e12)),
  category_id       uuid references public.categories (id) on delete set null,
  reason            text not null,
  current_alternative text,
  urgency           public.urgency_level not null default 'medium',
  visibility        public.request_visibility not null default 'public',
  group_id          uuid,  -- FK added in 0005 once groups exists
  blind_voting      boolean not null default false,
  status            public.request_status not null default 'open',
  moderation        public.moderation_status not null default 'visible',

  -- Decision the author ultimately made. Null while undecided.
  decision          public.decision_outcome,
  decided_at        timestamptz,
  decision_note     text,

  closes_at         timestamptz not null,
  -- Denormalised tallies, maintained exclusively by the voting RPC and
  -- the vote triggers in 0012. Never written directly by clients.
  buy_votes         integer not null default 0 check (buy_votes  >= 0),
  wait_votes        integer not null default 0 check (wait_votes >= 0),
  comments_count    integer not null default 0 check (comments_count >= 0),
  saves_count       integer not null default 0 check (saves_count    >= 0),
  views_count       integer not null default 0 check (views_count    >= 0),

  created_at        timestamptz not null default timezone('utc', now()),
  updated_at        timestamptz not null default timezone('utc', now()),

  constraint purchase_requests_title_length  check (length(btrim(title)) between 3 and 120),
  constraint purchase_requests_reason_length check (length(btrim(reason)) between 3 and 1000),
  constraint purchase_requests_description_length
    check (description is null or length(description) <= 4000),
  constraint purchase_requests_closes_after_creation check (closes_at > created_at),
  -- A group-visible request must name its group, and only a group-visible
  -- request may name one.
  constraint purchase_requests_group_consistency check (
    (visibility = 'group' and group_id is not null)
    or (visibility <> 'group' and group_id is null)
  ),
  constraint purchase_requests_decision_timestamp check (
    (decision is null and decided_at is null)
    or (decision is not null and decided_at is not null)
  )
);

comment on table public.purchase_requests is
  'A "should I buy this?" post. buy_votes / wait_votes are denormalised tallies kept in sync by triggers; treat public.votes as the source of truth.';
comment on column public.purchase_requests.blind_voting is
  'When true, a viewer must cast their vote before the tally is revealed to them. Enforced in the read path by the request_feed view and the client.';

create index if not exists purchase_requests_author_idx
  on public.purchase_requests (author_id, created_at desc);
create index if not exists purchase_requests_feed_idx
  on public.purchase_requests (visibility, moderation, status, created_at desc);
create index if not exists purchase_requests_category_idx
  on public.purchase_requests (category_id, created_at desc);
create index if not exists purchase_requests_group_idx
  on public.purchase_requests (group_id, created_at desc)
  where group_id is not null;
create index if not exists purchase_requests_closes_at_idx
  on public.purchase_requests (closes_at)
  where status = 'open';
create index if not exists purchase_requests_title_trgm_idx
  on public.purchase_requests using gin (title extensions.gin_trgm_ops);
-- Trending: most-voted recent posts.
create index if not exists purchase_requests_trending_idx
  on public.purchase_requests ((buy_votes + wait_votes) desc, created_at desc)
  where moderation = 'visible' and visibility = 'public';

drop trigger if exists purchase_requests_set_updated_at on public.purchase_requests;
create trigger purchase_requests_set_updated_at
  before update on public.purchase_requests
  for each row execute function public.tg_set_updated_at();

-- ---------------------------------------------------------------------
-- purchase_images
-- ---------------------------------------------------------------------
create table if not exists public.purchase_images (
  id          uuid primary key default extensions.gen_random_uuid(),
  request_id  uuid not null references public.purchase_requests (id) on delete cascade,
  storage_path text not null,
  width       integer check (width  is null or width  > 0),
  height      integer check (height is null or height > 0),
  sort_order  integer not null default 0,
  created_at  timestamptz not null default timezone('utc', now()),
  unique (request_id, sort_order)
);

comment on column public.purchase_images.storage_path is
  'Object path inside the "request-images" storage bucket, e.g. "<user_id>/<request_id>/0.jpg". Resolve to a URL client-side; do not store signed URLs.';

create index if not exists purchase_images_request_idx
  on public.purchase_images (request_id, sort_order);

-- ---------------------------------------------------------------------
-- purchase_alternatives · cheaper / different options suggested by the
-- community or recorded by the author
-- ---------------------------------------------------------------------
create table if not exists public.purchase_alternatives (
  id            uuid primary key default extensions.gen_random_uuid(),
  request_id    uuid not null references public.purchase_requests (id) on delete cascade,
  suggested_by  uuid references public.profiles (id) on delete set null,
  title         text not null,
  url           text,
  price         numeric(14, 2) check (price is null or (price >= 0 and price < 1e12)),
  currency      char(3)
                  constraint purchase_alternatives_currency_shape
                  check (currency is null or public.is_iso_currency(currency)),
  note          text,
  upvotes       integer not null default 0 check (upvotes >= 0),
  moderation    public.moderation_status not null default 'visible',
  created_at    timestamptz not null default timezone('utc', now()),
  updated_at    timestamptz not null default timezone('utc', now()),
  constraint purchase_alternatives_title_length check (length(btrim(title)) between 2 and 120),
  constraint purchase_alternatives_price_currency
    check ((price is null) = (currency is null)),
  -- Reject anything that is not a plain http(s) link.
  constraint purchase_alternatives_url_shape
    check (url is null or url ~* '^https?://[^\s]+$')
);

create index if not exists purchase_alternatives_request_idx
  on public.purchase_alternatives (request_id, upvotes desc, created_at desc);

drop trigger if exists purchase_alternatives_set_updated_at on public.purchase_alternatives;
create trigger purchase_alternatives_set_updated_at
  before update on public.purchase_alternatives
  for each row execute function public.tg_set_updated_at();
