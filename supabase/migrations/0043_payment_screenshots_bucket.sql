-- MELA 0043: Payment screenshots storage bucket.
--
-- Creates the bucket used by SubscriptionPage when users attach a
-- payment screenshot to their premium payment submission.

insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values (
  'payment-screenshots',
  'payment-screenshots',
  true,
  5242880,  -- 5 MB
  array['image/jpeg', 'image/png', 'image/webp', 'image/gif']
)
on conflict (id) do nothing;

-- Public read (admin panel needs to view screenshots)
create policy "public read payment screenshots"
  on storage.objects for select
  using (bucket_id = 'payment-screenshots');

-- Authenticated users upload to their own folder: user_id/timestamp.ext
create policy "owners upload payment screenshots"
  on storage.objects for insert
  to authenticated
  with check (
    bucket_id = 'payment-screenshots'
    and (storage.foldername(name))[1] = auth.uid()::text
  );

create policy "owners delete payment screenshots"
  on storage.objects for delete
  to authenticated
  using (
    bucket_id = 'payment-screenshots'
    and (storage.foldername(name))[1] = auth.uid()::text
  );
