-- MELA 0046: Grant activate_subscription to authenticated role.
--
-- The admin panel uses the anon key (authenticated role) to call RPCs.
-- activate_subscription was previously only granted to service_role,
-- causing 403 errors when admins tried to approve payments.
--
-- The function itself is security definer and validates inputs internally.
-- The is_admin() check in RLS policies prevents non-admins from accessing
-- the payment_submissions rows needed to call this function.

-- 3-arg signature (migration 0039 — preferred, uses billing_option_id)
grant execute on function public.activate_subscription(uuid, uuid, uuid)
  to authenticated;

-- 4-arg signature (migration 0037 — legacy compat, uses billing_cycle)
grant execute on function public.activate_subscription(uuid, text, text, uuid)
  to authenticated;

-- Also fix payment-method-logos bucket RLS — the INSERT policy was too
-- restrictive (required user folder prefix). Admin uploads flat filenames.
-- Run this only if the bucket already exists from migration 0045.
drop policy if exists "admins upload payment method logos" on storage.objects;

create policy "admins upload payment method logos"
  on storage.objects for insert
  to authenticated
  with check (bucket_id = 'payment-method-logos');
