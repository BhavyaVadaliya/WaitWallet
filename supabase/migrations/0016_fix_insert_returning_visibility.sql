-- =====================================================================
-- WaitWallet · 0016 · Fix: INSERT ... RETURNING blocked by RLS
-- =====================================================================
-- THE BUG
--
-- 0010 defined the read policy on purchase_requests as:
--
--     for select using (public.can_view_request(id))
--
-- can_view_request() is STABLE and re-reads purchase_requests to find
-- the row it is being asked about. That is fine for a plain SELECT, but
-- it breaks INSERT ... RETURNING:
--
--   * Postgres evaluates the SELECT policy against the newly inserted
--     row so it can be returned.
--   * A STABLE function executes against the snapshot taken at the
--     start of the statement, in which the new row DOES NOT YET EXIST.
--   * can_view_request() therefore finds nothing, returns false, and
--     the insert is rejected with
--         "new row violates row-level security policy".
--
-- Impact: every create went through PostgREST, and supabase-js's
-- .insert().select() always adds RETURNING - so posting a purchase
-- request failed outright. A plain INSERT with no RETURNING succeeded,
-- which is why the defect was invisible until the policies were
-- exercised against a real database.
--
-- THE FIX
--
-- Express visibility directly from the row's own columns. The row being
-- checked is supplied by Postgres, so nothing has to be read back and
-- the snapshot problem disappears. The semantics are unchanged - this
-- is the same decision tree can_view_request() implements, inlined.
--
-- can_view_request() is deliberately KEPT, and still used by the votes,
-- comments, images and alternatives policies. Those reference a row in
-- a *different*, already-committed table, so the snapshot issue cannot
-- arise there.
-- =====================================================================

drop policy if exists purchase_requests_select on public.purchase_requests;

create policy purchase_requests_select on public.purchase_requests
  for select using (
    -- The author always sees their own post, even once hidden.
    author_id = auth.uid()

    -- Staff see everything, including removed content, for moderation.
    or public.is_admin()

    or (
      -- Hidden or removed content is invisible to everyone else.
      moderation not in ('hidden', 'removed')

      -- A block in either direction hides the content. With an
      -- anonymous viewer (auth.uid() is null) this is false, so public
      -- posts stay readable when signed out.
      and not public.is_blocked_between(author_id, auth.uid())

      and (
        visibility = 'public'
        or (visibility = 'followers' and public.is_following(auth.uid(), author_id))
        or (visibility = 'group'     and public.is_group_member(group_id))
      )
    )
  );

comment on policy purchase_requests_select on public.purchase_requests is
  'Visibility evaluated from the row itself. Do not reintroduce a helper that re-reads this table: it breaks INSERT ... RETURNING. See migration 0016.';


-- ---------------------------------------------------------------------
-- The same hazard, defensively closed on `groups`.
--
-- groups_select called is_group_member(id), which reads group_members.
-- The owner's membership row is created by an AFTER INSERT trigger, so
-- for INSERT ... RETURNING on a private group the membership is not
-- visible to a STABLE function yet.
--
-- In practice groups are created through create_group(), which is
-- SECURITY DEFINER and so bypasses RLS entirely - but relying on "no
-- caller ever inserts directly" is a weaker guarantee than simply
-- letting the owner match on the row's own column.
-- ---------------------------------------------------------------------
drop policy if exists groups_select on public.groups;

create policy groups_select on public.groups
  for select using (
    owner_id = auth.uid()
    or not is_private
    or public.is_group_member(id)
    or public.is_admin()
  );
