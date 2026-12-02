-- MELA 0045: Ensure business-avatars and payment-screenshots buckets exist.
-- Safe to run even if policies already exist — drops them first then recreates.

-- ── business-avatars ─────────────────────────────────────────────────────────

insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values (
  'business-avatars',
  'business-avatars',
  true,
  2097152,
  array['image/jpeg', 'image/png', 'image/webp', 'image/gif']
)
on conflict (id) do update set
  public            = true,
  file_size_limit   = 2097152,
  allowed_mime_types = array['image/jpeg', 'image/png', 'image/webp', 'image/gif'];

drop policy if exists "public read business avatars"          on storage.objects;
drop policy if exists "owners upload own business avatar"     on storage.objects;
drop policy if exists "owners update own business avatar"     on storage.objects;
drop policy if exists "owners delete own business avatar"     on storage.objects;

create policy "public read business avatars"
  on storage.objects for select
  using (bucket_id = 'business-avatars');

create policy "owners upload own business avatar"
  on storage.objects for insert
  to authenticated
  with check (
    bucket_id = 'business-avatars'
    and (storage.foldername(name))[1] = auth.uid()::text
  );

create policy "owners update own business avatar"
  on storage.objects for update
  to authenticated
  using (
    bucket_id = 'business-avatars'
    and (storage.foldername(name))[1] = auth.uid()::text
  );

create policy "owners delete own business avatar"
  on storage.objects for delete
  to authenticated
  using (
    bucket_id = 'business-avatars'
    and (storage.foldername(name))[1] = auth.uid()::text
  );

-- ── payment-screenshots ───────────────────────────────────────────────────────

insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values (
  'payment-screenshots',
  'payment-screenshots',
  true,
  5242880,
  array['image/jpeg', 'image/png', 'image/webp', 'image/gif']
)
on conflict (id) do update set
  public            = true,
  file_size_limit   = 5242880,
  allowed_mime_types = array['image/jpeg', 'image/png', 'image/webp', 'image/gif'];

drop policy if exists "public read payment screenshots"   on storage.objects;
drop policy if exists "owners upload payment screenshots" on storage.objects;
drop policy if exists "owners delete payment screenshots" on storage.objects;

create policy "public read payment screenshots"
  on storage.objects for select
  using (bucket_id = 'payment-screenshots');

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

-- ── payment-method-logos ─────────────────────────────────────────────────────

insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values (
  'payment-method-logos',
  'payment-method-logos',
  true,
  1048576,
  array['image/jpeg', 'image/png', 'image/webp', 'image/svg+xml']
)
on conflict (id) do update set
  public            = true,
  file_size_limit   = 1048576,
  allowed_mime_types = array['image/jpeg', 'image/png', 'image/webp', 'image/svg+xml'];

drop policy if exists "public read payment method logos"    on storage.objects;
drop policy if exists "admins upload payment method logos"  on storage.objects;
drop policy if exists "admins delete payment method logos"  on storage.objects;

create policy "public read payment method logos"
  on storage.objects for select
  using (bucket_id = 'payment-method-logos');

create policy "admins upload payment method logos"
  on storage.objects for insert
  to authenticated
  with check (bucket_id = 'payment-method-logos');

create policy "admins delete payment method logos"
  on storage.objects for delete
  to authenticated
  using (bucket_id = 'payment-method-logos');
