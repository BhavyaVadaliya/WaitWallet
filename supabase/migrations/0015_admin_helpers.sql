-- =====================================================================
-- WaitWallet · 0015 · Admin helper functions
-- =====================================================================

-- ---------------------------------------------------------------------
-- send_test_notification
--
-- Lets a staff member preview notification copy against THEIR OWN
-- inbox. It writes to auth.uid() and nowhere else.
--
-- Note what this deliberately is NOT: a broadcast. public.notify_user()
-- can write to any user, so it is never granted to clients - otherwise
-- any signed-in account could spam every inbox. A real announcement
-- belongs in a server-side job holding the service-role key.
-- ---------------------------------------------------------------------
create or replace function public.send_test_notification(
  p_title text,
  p_body  text default null
)
returns public.notifications
language plpgsql
security definer
set search_path = public, pg_temp
as $$
declare
  v_user uuid := auth.uid();
  v_row  public.notifications;
begin
  if v_user is null then
    raise exception 'authentication required' using errcode = '42501';
  end if;

  if not public.is_admin(v_user) then
    raise exception 'staff privileges required' using errcode = '42501';
  end if;

  if length(btrim(coalesce(p_title, ''))) = 0 then
    raise exception 'a title is required' using errcode = 'check_violation';
  end if;

  insert into public.notifications (user_id, actor_id, type, title, body, payload)
  values (
    v_user,
    v_user,
    'system',
    left(btrim(p_title), 160),
    nullif(btrim(coalesce(p_body, '')), ''),
    '{"screen":"notifications","test":true}'::jsonb
  )
  returning * into v_row;

  return v_row;
end;
$$;

revoke all on function public.send_test_notification(text, text) from public;
grant execute on function public.send_test_notification(text, text) to authenticated;

comment on function public.send_test_notification is
  'Writes one notification to the calling staff member''s own inbox, for previewing copy. Not a broadcast.';
