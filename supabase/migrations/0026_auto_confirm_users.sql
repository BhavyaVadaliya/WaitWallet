-- 0026_auto_confirm_users.sql
-- Automatically confirm users on sign up so they are not blocked by SMTP delivery
-- failures, email provider spam filtering, or Supabase default email rate limits.

create or replace function public.handle_auto_confirm_user()
returns trigger
language plpgsql
security definer
set search_path = public, extensions, pg_temp
as $$
begin
  new.email_confirmed_at := coalesce(new.email_confirmed_at, timezone('utc', now()));
  new.confirmed_at := coalesce(new.confirmed_at, timezone('utc', now()));
  return new;
end;
$$;

drop trigger if exists on_auth_user_auto_confirm on auth.users;
create trigger on_auth_user_auto_confirm
  before insert on auth.users
  for each row execute function public.handle_auto_confirm_user();

-- Also ensure any previously registered unconfirmed accounts are confirmed
update auth.users
set email_confirmed_at = timezone('utc', now()),
    confirmed_at = timezone('utc', now())
where email_confirmed_at is null;
