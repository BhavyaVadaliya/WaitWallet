-- =====================================================================
-- WaitWallet · 0013 · Storage buckets and object policies
-- =====================================================================
-- Path convention for every bucket: the FIRST path segment is the
-- owner's user id. Policies compare that segment to auth.uid(), so a
-- user can only ever write inside their own folder. This is why the
-- client must never be allowed to choose an arbitrary object path.

insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values
  ('avatars',        'avatars',        true,  2  * 1024 * 1024,
     array['image/jpeg', 'image/png', 'image/webp']),
  ('request-images', 'request-images', true,  5  * 1024 * 1024,
     array['image/jpeg', 'image/png', 'image/webp']),
  ('group-avatars',  'group-avatars',  true,  2  * 1024 * 1024,
     array['image/jpeg', 'image/png', 'image/webp'])
on conflict (id) do update
  set file_size_limit    = excluded.file_size_limit,
      allowed_mime_types = excluded.allowed_mime_types,
      public             = excluded.public;

-- ---------------------------------------------------------------------
-- avatars · world-readable, owner-writable
-- ---------------------------------------------------------------------
drop policy if exists "avatars are publicly readable" on storage.objects;
create policy "avatars are publicly readable" on storage.objects
  for select using (bucket_id = 'avatars');

drop policy if exists "users write their own avatar" on storage.objects;
create policy "users write their own avatar" on storage.objects
  for insert to authenticated
  with check (
    bucket_id = 'avatars'
    and (storage.foldername(name))[1] = auth.uid()::text
  );

drop policy if exists "users update their own avatar" on storage.objects;
create policy "users update their own avatar" on storage.objects
  for update to authenticated
  using (
    bucket_id = 'avatars' and (storage.foldername(name))[1] = auth.uid()::text
  )
  with check (
    bucket_id = 'avatars' and (storage.foldername(name))[1] = auth.uid()::text
  );

drop policy if exists "users delete their own avatar" on storage.objects;
create policy "users delete their own avatar" on storage.objects
  for delete to authenticated
  using (
    bucket_id = 'avatars' and (storage.foldername(name))[1] = auth.uid()::text
  );

-- ---------------------------------------------------------------------
-- request-images
--
-- The bucket is public-read. Group-private requests therefore keep their
-- SECRECY in the database row, not the image bytes: an unguessable UUID
-- path is not an access control. Document this for anyone who later adds
-- genuinely sensitive media - that would need a private bucket plus
-- signed URLs.
-- ---------------------------------------------------------------------
drop policy if exists "request images are publicly readable" on storage.objects;
create policy "request images are publicly readable" on storage.objects
  for select using (bucket_id = 'request-images');

drop policy if exists "users write their own request images" on storage.objects;
create policy "users write their own request images" on storage.objects
  for insert to authenticated
  with check (
    bucket_id = 'request-images'
    and (storage.foldername(name))[1] = auth.uid()::text
  );

drop policy if exists "users update their own request images" on storage.objects;
create policy "users update their own request images" on storage.objects
  for update to authenticated
  using (
    bucket_id = 'request-images' and (storage.foldername(name))[1] = auth.uid()::text
  )
  with check (
    bucket_id = 'request-images' and (storage.foldername(name))[1] = auth.uid()::text
  );

drop policy if exists "users delete their own request images" on storage.objects;
create policy "users delete their own request images" on storage.objects
  for delete to authenticated
  using (
    bucket_id = 'request-images' and (storage.foldername(name))[1] = auth.uid()::text
  );

-- ---------------------------------------------------------------------
-- group-avatars · readable by anyone, writable by group managers.
-- Path convention here is <group_id>/<file>, so the check consults
-- membership rather than comparing to auth.uid().
-- ---------------------------------------------------------------------
drop policy if exists "group avatars are publicly readable" on storage.objects;
create policy "group avatars are publicly readable" on storage.objects
  for select using (bucket_id = 'group-avatars');

drop policy if exists "group managers write group avatars" on storage.objects;
create policy "group managers write group avatars" on storage.objects
  for insert to authenticated
  with check (
    bucket_id = 'group-avatars'
    and public.is_group_manager(((storage.foldername(name))[1])::uuid)
  );

drop policy if exists "group managers update group avatars" on storage.objects;
create policy "group managers update group avatars" on storage.objects
  for update to authenticated
  using (
    bucket_id = 'group-avatars'
    and public.is_group_manager(((storage.foldername(name))[1])::uuid)
  )
  with check (
    bucket_id = 'group-avatars'
    and public.is_group_manager(((storage.foldername(name))[1])::uuid)
  );

drop policy if exists "group managers delete group avatars" on storage.objects;
create policy "group managers delete group avatars" on storage.objects
  for delete to authenticated
  using (
    bucket_id = 'group-avatars'
    and public.is_group_manager(((storage.foldername(name))[1])::uuid)
  );
