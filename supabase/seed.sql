-- =====================================================================
-- WaitWallet · seed.sql
-- =====================================================================
-- Two sections:
--   1. REFERENCE DATA - categories, achievements, app settings, game
--      products. Safe and expected in production.
--   2. DEVELOPMENT DATA - demo users and posts. Guarded so it only runs
--      when you explicitly opt in.
--
-- Everything is idempotent: re-running this file never duplicates rows.
--
--   supabase db reset               # applies migrations + this seed
--   psql "$DATABASE_URL" -f supabase/seed.sql
-- =====================================================================


-- ---------------------------------------------------------------------
-- 1. REFERENCE DATA
-- ---------------------------------------------------------------------

insert into public.categories (slug, name, emoji, color, sort_order) values
  ('technology',  'Technology',    '📱', '#269A68', 10),
  ('fashion',     'Fashion',       '👕', '#DC6666', 20),
  ('home',        'Home & Living', '🛋️', '#8C6FF0', 30),
  ('food',        'Food & Drink',  '🍕', '#E8A33D', 40),
  ('travel',      'Travel',        '✈️', '#3D9BE8', 50),
  ('fitness',     'Fitness',       '🏃', '#2BB673', 60),
  ('beauty',      'Beauty',        '💄', '#E86FA6', 70),
  ('gaming',      'Gaming',        '🎮', '#6F7BF0', 80),
  ('books',       'Books & Media', '📚', '#A8763E', 90),
  ('kids',        'Kids & Baby',   '🧸', '#F0A26F', 100),
  ('auto',        'Auto',          '🚗', '#5A6572', 110),
  ('other',       'Other',         '🛍️', '#78818D', 999)
on conflict (slug) do update
  set name       = excluded.name,
      emoji      = excluded.emoji,
      color      = excluded.color,
      sort_order = excluded.sort_order;


-- Achievement catalogue. `rule` is read by the client-side evaluator in
-- src/features/achievements; adding a row here is enough to ship a new
-- badge, provided the metric name already exists.
insert into public.achievements (code, name, description, emoji, rule, points, sort_order) values
  ('first_request',   'First Ask',        'Published your first purchase request.',            '🎉', '{"metric":"requests_created","gte":1}',   10,  10),
  ('five_requests',   'Serial Shopper',   'Published five purchase requests.',                 '🛍️', '{"metric":"requests_created","gte":5}',   25,  20),
  ('first_vote',      'First Opinion',    'Voted on someone else''s purchase request.',        '👍', '{"metric":"votes_cast","gte":1}',         10,  30),
  ('fifty_votes',     'Trusted Advisor',  'Cast fifty votes for the community.',               '🏆', '{"metric":"votes_cast","gte":50}',        50,  40),
  ('first_wait',      'Patience Pays',    'Decided to wait on a purchase after asking.',       '⏳', '{"metric":"decisions_not_purchased","gte":1}', 20, 50),
  ('ten_waits',       'Impulse Tamer',    'Chose to wait on ten different purchases.',         '🧘', '{"metric":"decisions_not_purchased","gte":10}', 75, 60),
  ('first_comment',   'Conversationalist','Left your first comment.',                          '💬', '{"metric":"comments_written","gte":1}',   10,  70),
  ('helpful_ten',     'Crowd Favourite',  'Your comments received fifty likes in total.',      '❤️', '{"metric":"comment_likes_received","gte":50}', 40, 80),
  ('group_founder',   'Community Builder','Created a private group.',                          '👥', '{"metric":"groups_created","gte":1}',     20,  90),
  ('game_rookie',     'Price Rookie',     'Completed your first price-guessing game.',         '🎯', '{"metric":"games_played","gte":1}',       10, 100),
  ('game_sharp',      'Sharp Eye',        'Scored 400 or more in a single price game.',        '🔥', '{"metric":"best_game_score","gte":400}',  60, 110),
  ('week_streak',     'Seven Day Streak', 'Opened WaitWallet seven days in a row.',            '📅', '{"metric":"login_streak","gte":7}',       35, 120)
on conflict (code) do update
  set name        = excluded.name,
      description = excluded.description,
      emoji       = excluded.emoji,
      rule        = excluded.rule,
      points      = excluded.points,
      sort_order  = excluded.sort_order;


-- Remote config. `is_public` rows are readable by every client.
insert into public.app_settings (key, value, description, is_public) values
  ('min_supported_build',   '1'::jsonb,
     'Clients older than this are asked to update.', true),
  ('feature_games',         'true'::jsonb,
     'Show the price-guessing game tab.', true),
  ('feature_groups',        'true'::jsonb,
     'Enable private groups.', true),
  ('feature_push',          'false'::jsonb,
     'Enable push notification registration. Off until an EAS project id is configured.', true),
  ('max_images_per_request','4'::jsonb,
     'Upload limit enforced by the client and by the storage policy size cap.', true),
  ('default_voting_hours',  '72'::jsonb,
     'Default voting window for a new request, in hours.', true),
  ('advisor_disclaimer',
     '"WaitWallet offers general decision support, not professional financial advice."'::jsonb,
     'Shown beneath every advisor result.', true)
on conflict (key) do update
  set value       = excluded.value,
      description = excluded.description,
      is_public   = excluded.is_public;


-- ---------------------------------------------------------------------
-- Price-guessing game products.
--
-- IMPORTANT: `actual_price` is EDITORIAL REFERENCE DATA chosen to make
-- the game playable. These are not scraped, not live, and not verified
-- market prices. Never present them as what something costs today.
-- Replace them from the admin dashboard with your own curated list.
-- ---------------------------------------------------------------------
insert into public.price_games (title, actual_price, currency, hint, difficulty, source_note, category_id)
select v.title, v.price, 'USD', v.hint, v.difficulty,
       'Seeded reference value for gameplay only - not a live market price.',
       (select id from public.categories c where c.slug = v.slug)
from (values
  ('Mid-range wireless over-ear headphones', 149.00, 'A popular commuting choice.',        1, 'technology'),
  ('Entry-level robot vacuum',               229.00, 'It maps one floor.',                  2, 'home'),
  ('Pair of classic canvas sneakers',         65.00, 'A wardrobe staple for decades.',      1, 'fashion'),
  ('Espresso machine for home use',          449.00, 'Semi-automatic, with a steam wand.',  2, 'home'),
  ('Carry-on hardshell suitcase',            179.00, 'Cabin-size, four wheels.',            2, 'travel'),
  ('Adjustable dumbbell set',                329.00, 'Replaces a whole rack.',              3, 'fitness'),
  ('Current-generation games console',       499.00, 'Disc drive included.',                1, 'gaming'),
  ('Air fryer, six litre',                   119.00, 'Family sized.',                       1, 'home'),
  ('Mechanical keyboard, 75 percent layout', 159.00, 'Hot-swappable switches.',             2, 'technology'),
  ('Noise-cancelling earbuds',               199.00, 'Flagship tier, with a charging case.',2, 'technology'),
  ('Electric standing desk frame',           399.00, 'Dual motor, no desktop included.',    3, 'home'),
  ('Hardcover bestseller novel',              28.00, 'Just published.',                     1, 'books')
) as v(title, price, hint, difficulty, slug)
where not exists (
  select 1 from public.price_games pg where pg.title = v.title
);


-- ---------------------------------------------------------------------
-- 2. DEVELOPMENT DATA
--
-- Demo content requires real auth.users rows, which this file cannot
-- create portably (passwords must be hashed by GoTrue). Create the demo
-- accounts first, then run:
--
--   select public.seed_demo_content();
--
-- The function is a no-op unless at least two confirmed users exist, and
-- it never touches data that already exists.
-- ---------------------------------------------------------------------
create or replace function public.seed_demo_content()
returns text
language plpgsql
security definer
set search_path = public, auth, pg_temp
as $$
declare
  v_users  uuid[];
  v_author uuid;
  v_voter  uuid;
  v_req    uuid;
  v_cat    uuid;
  v_made   integer := 0;
begin
  select array_agg(id order by created_at) into v_users
  from (select id, created_at from auth.users limit 5) u;

  if v_users is null or array_length(v_users, 1) < 2 then
    return 'Skipped: create at least two users first (sign up in the app), then re-run.';
  end if;

  v_author := v_users[1];
  v_voter  := v_users[2];
  select id into v_cat from public.categories where slug = 'technology';

  if exists (select 1 from public.purchase_requests where author_id = v_author) then
    return 'Skipped: demo content already present for the first user.';
  end if;

  insert into public.purchase_requests (
    author_id, title, description, price, currency, category_id,
    reason, current_alternative, urgency, visibility, closes_at
  ) values (
    v_author,
    'Noise-cancelling headphones for the commute',
    'My current pair is four years old and the padding is flaking. I take the train 90 minutes a day.',
    279.00, 'USD', v_cat,
    'The commute is genuinely unpleasant without them and I use them daily.',
    'Repairing the old pair for about 40 USD',
    'medium', 'public',
    timezone('utc', now()) + interval '3 days'
  ) returning id into v_req;

  insert into public.votes (request_id, voter_id, choice, reason)
  values (v_req, v_voter, 'buy', 'Daily use over four years already paid for itself.')
  on conflict do nothing;

  insert into public.comments (request_id, author_id, body)
  values (v_req, v_voter, 'Check for last-generation models - usually a third cheaper and nearly identical.');

  v_made := 1;
  return format('Created %s demo request(s) for user %s.', v_made, v_author);
end;
$$;

comment on function public.seed_demo_content is
  'Development helper. Creates a small amount of demo content once real auth users exist. Safe to call repeatedly.';
