-- MELA 0047: Add missing admin write policies.
--
-- Migration 0018 added admin SELECT + limited UPDATE policies but missed:
--   - Admin UPDATE on businesses (needed for editing business details)
--   - Admin INSERT on subscriptions (needed for grant premium upsert)
--   - Admin UPDATE on businesses returning the updated row

-- Admin can update any business (edit name, phone, closing_time, etc.)
drop policy if exists "admin update businesses" on public.businesses;
create policy "admin update businesses"
  on public.businesses for update
  using (public.is_admin())
  with check (public.is_admin());

-- Admin can insert subscriptions (needed for grant premium when no row exists yet)
drop policy if exists "admin insert subscriptions" on public.subscriptions;
create policy "admin insert subscriptions"
  on public.subscriptions for insert
  to authenticated
  with check (public.is_admin());

-- Admin can update products (edit price, stock, name)
drop policy if exists "admin update products" on public.products;
create policy "admin update products"
  on public.products for update
  using (public.is_admin())
  with check (public.is_admin());

-- Admin can delete products
drop policy if exists "admin delete products" on public.products;
create policy "admin delete products"
  on public.products for delete
  using (public.is_admin());

-- Admin can insert products (add product to any business)
drop policy if exists "admin insert products" on public.products;
create policy "admin insert products"
  on public.products for insert
  to authenticated
  with check (public.is_admin());
