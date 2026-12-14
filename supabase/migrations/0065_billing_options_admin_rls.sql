-- MELA 0065: Fix account_billing_options admin RLS.
--
-- The original SELECT policy only returned is_active = true rows.
-- When an admin deactivated a row, the update succeeded but the
-- chained .select() in updateAccountBillingOption found 0 rows
-- (the row was now inactive and invisible), causing a "no rows"
-- error that was silently swallowed. The admin UI appeared to
-- do nothing even though the DB was updated correctly.
--
-- Fix: add a separate admin SELECT policy that returns ALL rows
-- regardless of is_active so the admin panel can see and manage
-- inactive options.

-- Drop the existing combined policy and recreate as explicit FOR ALL
drop policy if exists "admins manage account billing options" on public.account_billing_options;

-- Admin can read ALL rows (active or not)
drop policy if exists "admins select all account billing options" on public.account_billing_options;
create policy "admins select all account billing options"
  on public.account_billing_options for select
  using (public.is_admin());

-- Admin can insert
drop policy if exists "admins insert account billing options" on public.account_billing_options;
create policy "admins insert account billing options"
  on public.account_billing_options for insert
  with check (public.is_admin());

-- Admin can update
drop policy if exists "admins update account billing options" on public.account_billing_options;
create policy "admins update account billing options"
  on public.account_billing_options for update
  using (public.is_admin())
  with check (public.is_admin());

-- Admin can delete
drop policy if exists "admins delete account billing options" on public.account_billing_options;
create policy "admins delete account billing options"
  on public.account_billing_options for delete
  using (public.is_admin());
