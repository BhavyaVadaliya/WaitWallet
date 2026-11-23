-- =====================================================================
-- WaitWallet · 0023 · Realtime
-- =====================================================================
-- Supabase Realtime streams changes from a Postgres logical replication
-- publication called `supabase_realtime`. A table that is not in that
-- publication emits nothing, and - this is the part that wastes an
-- afternoon - subscribing to it still succeeds. The channel joins, the
-- callback never fires, and there is no error anywhere to explain why.
--
-- Only four tables are added, deliberately:
--
--   purchase_requests   vote tallies and the closing of a request
--   blind_tallies       the same, for a blind request the viewer may see
--   comments            a conversation appearing as it is written
--   notifications       the unread badge
--
-- Everything else is better served by a refetch on screen focus. A
-- stream of events nobody is looking at still costs a connection, a
-- replication slot's worth of work, and battery on a phone.
--
-- Realtime applies RLS to each subscriber before delivering a row, so a
-- client only receives changes to rows it could have selected. The app
-- does not rely on that alone: a change notification is treated as a
-- signal to refetch, never as data to render. See src/lib/realtime.ts.

-- ---------------------------------------------------------------------
-- REPLICA IDENTITY
--
-- The default is REPLICA IDENTITY DEFAULT, which puts only the primary
-- key in the `old` record of an UPDATE or DELETE. That is enough here:
-- the client uses the id to decide what to refetch and reads nothing
-- else from `old`. FULL would copy every column of every change into
-- the WAL, which costs more than it gives us.
--
-- It is set explicitly all the same, so that a future change to these
-- tables does not silently alter what subscribers receive.
-- ---------------------------------------------------------------------
alter table public.purchase_requests replica identity default;
alter table public.blind_tallies     replica identity default;
alter table public.comments          replica identity default;
alter table public.notifications     replica identity default;

-- ---------------------------------------------------------------------
-- Publication membership.
--
-- `alter publication … add table` fails if the table is already a
-- member, and this migration has to be safe to re-run, so each one is
-- guarded. The publication itself exists on a hosted Supabase project
-- but not in a bare Postgres (or in the PGlite test harness), so it is
-- created when missing.
-- ---------------------------------------------------------------------
do $$
declare
  t text;
begin
  if not exists (select 1 from pg_publication where pubname = 'supabase_realtime') then
    create publication supabase_realtime;
  end if;

  foreach t in array array[
    'purchase_requests',
    'blind_tallies',
    'comments',
    'notifications'
  ]
  loop
    if not exists (
      select 1
      from pg_publication_tables
      where pubname = 'supabase_realtime'
        and schemaname = 'public'
        and tablename = t
    ) then
      execute format('alter publication supabase_realtime add table public.%I', t);
    end if;
  end loop;
end;
$$;

comment on publication supabase_realtime is
  'Tables whose changes are streamed to clients. Adding a table here is the only way a Realtime subscription to it will ever fire.';
