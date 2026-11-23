-- =====================================================================
-- WaitWallet · 0025 · Private storage access for private group images
-- =====================================================================
-- Protects group-private request images while preserving public access
-- to public request images.
--
-- For objects in 'request-images':
-- 1. Path convention is: <author_id>/<request_id>/<file>
-- 2. If the request is group-private, only members of that group (and staff)
--    can read its images or generate signed URLs. Strangers are rejected.
-- 3. If the request is public, anyone can view its images.
-- =====================================================================

-- Ensure the request-images bucket is private so Supabase Storage CDN
-- enforces RLS policies instead of bypassing them on public URLs.
update storage.buckets
   set public = false
 where id = 'request-images';

drop policy if exists "request images are publicly readable" on storage.objects;
drop policy if exists "request images viewable if request viewable" on storage.objects;

create policy "request images viewable if request viewable" on storage.objects
  for select using (
    bucket_id = 'request-images'
    and (
      public.is_privileged_connection()
      or case
           when array_length(storage.foldername(name), 1) >= 2
                and (storage.foldername(name))[2] ~* '^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$'
             then public.can_view_request(((storage.foldername(name))[2])::uuid)
           else false
         end
    )
  );

comment on policy "request images viewable if request viewable" on storage.objects is
  'Ensures request image bytes can only be read if the caller is authorized to view the request via can_view_request(). Private group images are restricted to group members.';
